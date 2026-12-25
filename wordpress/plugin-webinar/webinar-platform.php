<?php
/**
 * Plugin Name: Webinar Platform Integration
 * Description: Public AWS webinar catalog for WordPress and Elementor.
 * Version: 0.2.0
 * Requires PHP: 8.0
 * Text Domain: webinar-platform
 */

if (!defined('ABSPATH')) {
    exit; // Block direct execution outside WordPress.
}

define('WEBINAR_PLATFORM_VERSION', '0.2.0');
define('WEBINAR_PLATFORM_PLUGIN_DIR', plugin_dir_path(__FILE__));
define('WEBINAR_PLATFORM_PLUGIN_URL', plugin_dir_url(__FILE__));

// Configure the public API base URL in wp-config.php, never an organizer endpoint.
// Example: define('WEBINAR_PLATFORM_PUBLIC_API_URL', 'https://example.execute-api.us-east-1.amazonaws.com/dev');
add_action('init', 'webinar_platform_initialize');

function webinar_platform_initialize(): void
{
    // Elementor's Shortcode widget can render this shortcode without Elementor Pro.
    add_shortcode('webinar_catalog', 'webinar_platform_render_catalog');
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
        $html .= '</article>';
    }
    return $html . '</section>';
}
