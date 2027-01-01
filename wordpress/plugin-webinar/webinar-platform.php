<?php
/**
 * Plugin Name: Webinar Platform Integration
 * Description: Public AWS webinar catalog and registration for WordPress and Elementor.
 * Version: 0.3.1
 * Requires PHP: 8.0
 * Text Domain: webinar-platform
 */

if (!defined('ABSPATH')) {
    exit; // Block direct execution outside WordPress.
}

define('WEBINAR_PLATFORM_VERSION', '0.3.1');
define('WEBINAR_PLATFORM_PLUGIN_DIR', plugin_dir_path(__FILE__));
define('WEBINAR_PLATFORM_PLUGIN_URL', plugin_dir_url(__FILE__));

// Configure the public API base URL in wp-config.php, never an organizer endpoint.
// Example: define('WEBINAR_PLATFORM_PUBLIC_API_URL', 'https://example.execute-api.us-east-1.amazonaws.com/dev');
add_action('init', 'webinar_platform_initialize');

function webinar_platform_initialize(): void
{
    // Elementor's Shortcode widget can render this shortcode without Elementor Pro.
    add_shortcode('webinar_catalog', 'webinar_platform_render_catalog');
    add_shortcode('webinar_registration', 'webinar_platform_render_registration');
}

/** Fetch validated public catalog data through WordPress's server-side HTTP client. */
function webinar_platform_fetch_catalog(): array
{
    $base = defined('WEBINAR_PLATFORM_PUBLIC_API_URL') ? WEBINAR_PLATFORM_PUBLIC_API_URL : '';
    if (!is_string($base) || !preg_match('~^https://[^/]+(?:/[^?#]*)?$~', $base)) {
        return ['error' => 'Webinar catalog is not configured.'];
    }
    $cache_key = 'webinar_platform_public_catalog_v1';
    $cached = get_transient($cache_key);
    if (is_array($cached)) {
        return $cached;
    }
    $response = wp_safe_remote_get(trailingslashit($base) . 'public/webinars', [
        'timeout' => 6,
        'redirection' => 0,
        'headers' => ['Accept' => 'application/json'],
    ]);
    if (is_wp_error($response) || wp_remote_retrieve_response_code($response) !== 200) {
        return ['error' => 'Webinars are temporarily unavailable.'];
    }
    $data = json_decode(wp_remote_retrieve_body($response), true);
    if (!is_array($data) || !isset($data['webinars']) || !is_array($data['webinars'])) {
        return ['error' => 'Webinars are temporarily unavailable.'];
    }
    // Cache only public response data; no organizer tokens or credentials are used.
    set_transient($cache_key, $data, 30);
    return $data;
}

/** Render safe public catalog HTML; an optional id selects a webinar detail view. */
function webinar_platform_render_catalog($attributes = []): string
{
    $attributes = shortcode_atts(['id' => ''], is_array($attributes) ? $attributes : [], 'webinar_catalog');
    $requested_id = sanitize_text_field((string) $attributes['id']);
    $data = webinar_platform_fetch_catalog();
    if (isset($data['error'])) {
        return '<p role="status">' . esc_html($data['error']) . '</p>';
    }
    $webinars = $data['webinars'];
    if ($requested_id !== '') {
        // Resolve details from the public catalog to avoid exposing private records.
        $webinars = array_values(array_filter($webinars, static function ($webinar) use ($requested_id) {
            return is_array($webinar) && isset($webinar['id']) && $webinar['id'] === $requested_id;
        }));
    }
    // Distinguish an unavailable webinar from an empty public catalog.
    if (!$webinars) {
        if ($requested_id !== '') {
            return '<p role="status">Webinar not found or no longer available.</p>';
        }
        return '<p role="status">No upcoming webinars are available.</p>';
    }
    $html = '<section class="webinar-platform-catalog" aria-label="Upcoming webinars">';
    foreach ($webinars as $webinar) {
        // Escape all remotely supplied fields before including them in HTML.
        if (!is_array($webinar) || !isset($webinar['title'], $webinar['startsAtUtc'])) {
            continue;
        }
        $title = esc_html((string) $webinar['title']);
        $description = esc_html((string) ($webinar['description'] ?? ''));
        $timestamp = strtotime((string) $webinar['startsAtUtc']);
        $date = $timestamp ? esc_html(gmdate('M j, Y g:i A', $timestamp) . ' UTC') : 'Date to be announced';
        $timezone = esc_html((string) ($webinar['timezone'] ?? 'UTC'));
        $html .= '<article class="webinar-platform-event"><h3>' . $title . '</h3>';
        $html .= '<p><time>' . $date . '</time> (' . $timezone . ')</p>';
        if ($description !== '') {
            $html .= '<p>' . nl2br($description) . '</p>';
        }
        if (isset($webinar['availableSeats']) && is_int($webinar['availableSeats'])) {
            $html .= '<p>Available seats: ' . esc_html((string) $webinar['availableSeats']) . '</p>';
        }
        // Generate a separate registration form for each public webinar.
        // Editors do not need to maintain webinar IDs in WordPress.
        $event_id = isset($webinar['id']) && is_string($webinar['id']) ? $webinar['id'] : '';
        $seats = $webinar['availableSeats'] ?? null;
        if (preg_match('/^[A-Za-z0-9_-]{1,128}$/D', $event_id)
            && (!is_int($seats) || $seats > 0)) {
            $html .= webinar_platform_render_registration(['id' => $event_id]);
        } elseif (is_int($seats) && $seats <= 0) {
            // Avoid offering a registration form for a full event.
            $html .= '<p role="status">Registration is currently full.</p>';
        }
        $html .= '</article>';
    }
    return $html . '</section>';
}


/**
 * Render an accessible public registration form for a specific webinar.
 * Elementor can place [webinar_registration id="WEBINAR_ID"] in a Shortcode widget.
 */
function webinar_platform_render_registration($attributes = []): string
{
    $attributes = shortcode_atts(['id' => ''], is_array($attributes) ? $attributes : [], 'webinar_registration');
    $webinar_id = sanitize_text_field((string) $attributes['id']);
    if (!preg_match('/^[A-Za-z0-9_-]{1,128}$/D', $webinar_id)) {
        return '<p role="alert">Choose a valid webinar before registering.</p>';
    }

    // Never trust a status query parameter as a message or as attendee information.
    $notice = '';
    $notice_key = isset($_GET['wp_registration_notice']) && is_string($_GET['wp_registration_notice'])
        ? sanitize_text_field(wp_unslash($_GET['wp_registration_notice'])) : '';
    if (preg_match('/^[a-f0-9]{32}$/D', $notice_key)) {
        $stored = get_transient('webinar_registration_notice_' . $notice_key);
        if (is_array($stored) && isset($stored['status'], $stored['webinarId']) && hash_equals($webinar_id, (string) $stored['webinarId'])) {
            $message = $stored['status'] === 'accepted'
                ? 'Your request has been received. If registration is available, it has been accepted.'
                : ($stored['status'] === 'invalid' ? 'Check your name and email, then try again.'
                : ($stored['status'] === 'busy' ? 'Please wait before submitting another request.'
                : 'Registration is unavailable right now. Please try again later.'));
            $notice = '<p role="' . ($stored['status'] === 'accepted' ? 'status' : 'alert') . '">' . esc_html($message) . '</p>';
            delete_transient('webinar_registration_notice_' . $notice_key);
        }
    }

    $prefix = 'webinar-registration-' . substr(hash('sha256', $webinar_id), 0, 10);
    $action = esc_url(admin_url('admin-post.php'));
    $nonce = wp_nonce_field('webinar_register_' . $webinar_id, 'webinar_registration_nonce', true, false);
    return '<section class="webinar-platform-registration" aria-label="Webinar registration">'
        . $notice
        . '<form method="post" action="' . $action . '">'
        . '<input type="hidden" name="action" value="webinar_platform_register">'
        . '<input type="hidden" name="webinar_id" value="' . esc_attr($webinar_id) . '">'
        . $nonce
        . '<p><label for="' . esc_attr($prefix . '-name') . '">Your name</label> '
        . '<input id="' . esc_attr($prefix . '-name') . '" name="attendee_name" type="text" autocomplete="name" maxlength="160" required></p>'
        . '<p><label for="' . esc_attr($prefix . '-email') . '">Email address</label> '
        . '<input id="' . esc_attr($prefix . '-email') . '" name="attendee_email" type="email" autocomplete="email" maxlength="254" required></p>'
        // Honeypot is not a substitute for rate limits; hide it from assistive technology.
        . '<div aria-hidden="true" style="position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden">'
        . '<label for="' . esc_attr($prefix . '-website') . '">Leave this field blank</label>'
        . '<input id="' . esc_attr($prefix . '-website') . '" name="website" type="text" tabindex="-1" autocomplete="off"></div>'
        . '<button type="submit">Request registration</button>'
        . '</form></section>';
}

/** Process registration on the WordPress server, never exposing AWS secrets to the browser. */
function webinar_platform_handle_registration(): void
{
    // Redirect only to a local page; never trust an arbitrary return URL.
    $return_url = wp_get_referer();
    if (!$return_url) {
        $return_url = home_url('/');
    }
    $return_url = wp_validate_redirect($return_url, home_url('/'));
    $return_url = remove_query_arg('wp_registration_notice', $return_url);

    $webinar_id = isset($_POST['webinar_id']) && is_string($_POST['webinar_id'])
        ? sanitize_text_field(wp_unslash($_POST['webinar_id'])) : '';
    $nonce = isset($_POST['webinar_registration_nonce']) && is_string($_POST['webinar_registration_nonce'])
        ? sanitize_text_field(wp_unslash($_POST['webinar_registration_nonce'])) : '';
    // WordPress nonces mitigate CSRF but are not single-use authorization tokens.
    if (!preg_match('/^[A-Za-z0-9_-]{1,128}$/D', $webinar_id)
        || !wp_verify_nonce($nonce, 'webinar_register_' . $webinar_id)) {
        wp_die(esc_html__('Registration request could not be verified.', 'webinar-platform'), '', ['response' => 403]);
    }

    $name = isset($_POST['attendee_name']) && is_string($_POST['attendee_name'])
        ? sanitize_text_field(wp_unslash($_POST['attendee_name'])) : '';
    $email = isset($_POST['attendee_email']) && is_string($_POST['attendee_email'])
        ? sanitize_email(wp_unslash($_POST['attendee_email'])) : '';
    $honeypot = isset($_POST['website']) && is_string($_POST['website'])
        ? trim(wp_unslash($_POST['website'])) : '';
    $status = 'unavailable';
    if ($honeypot !== '') {
        // A generic acknowledgment avoids revealing which anti-abuse rule fired.
        $status = 'accepted';
    } elseif ($name === '' || strlen($name) > 640 || (function_exists("mb_strlen") && mb_strlen($name) > 160) || !is_email($email) || strlen($email) > 254) {
        $status = 'invalid';
    } else {
        // A coarse IP-based limit discourages scripted submissions without storing raw IPs.
        $ip = isset($_SERVER['REMOTE_ADDR']) && is_string($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : '';
        $limit_key = 'webinar_reg_limit_' . hash_hmac('sha256', $ip . '|' . $webinar_id, wp_salt('nonce'));
        if (get_transient($limit_key) !== false) {
            $status = 'busy';
        } else {
            set_transient($limit_key, '1', 10);
            $base = defined('WEBINAR_PLATFORM_PUBLIC_API_URL') ? WEBINAR_PLATFORM_PUBLIC_API_URL : '';
            if (is_string($base) && preg_match('~^https://[^/]+(?:/[^?#]*)?$~', $base)) {
                $response = wp_safe_remote_post(trailingslashit($base) . 'api/registrations', [
                    'timeout' => 10,
                    'redirection' => 0,
                    'headers' => ['Accept' => 'application/json', 'Content-Type' => 'application/json'],
                    'body' => wp_json_encode(['webinarId' => $webinar_id, 'name' => $name, 'email' => $email]),
                    'limit_response_size' => 4096,
                ]);
                if (!is_wp_error($response)) {
                    $code = wp_remote_retrieve_response_code($response);
                    $status = $code === 202 ? 'accepted' : ($code === 422 ? 'invalid' : 'unavailable');
                }
            }
        }
    }

    // Opaque one-time notice token: no name, email, or registration ID in the URL.
    $notice_key = bin2hex(random_bytes(16));
    set_transient('webinar_registration_notice_' . $notice_key, [
        'status' => $status, 'webinarId' => $webinar_id,
    ], 120);
    wp_safe_redirect(add_query_arg('wp_registration_notice', $notice_key, $return_url), 303);
    exit;
}

add_action('admin_post_nopriv_webinar_platform_register', 'webinar_platform_handle_registration');
add_action('admin_post_webinar_platform_register', 'webinar_platform_handle_registration');
