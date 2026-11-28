<?php
/**
 * Liquid Chat AI theme functions, REST API streaming proxy, and admin-only GitHub updater.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'LIQUID_CHAT_VERSION', wp_get_theme()->get( 'Version' ) ?: '1.0.0' );
define( 'LIQUID_CHAT_GITHUB_USER', 'git-nexv' );
define( 'LIQUID_CHAT_GITHUB_REPO', 'AI' );
define( 'LIQUID_CHAT_GITHUB_BRANCH', 'main' );

/**
 * Theme setup.
 */
add_action( 'after_setup_theme', function () {
	add_theme_support( 'title-tag' );
} );

/**
 * Prevent caching/minification plugins (e.g. W3 Total Cache) from breaking the chat app bundle.
 */
add_action( 'template_redirect', function () {
	if ( ! is_admin() ) {
		if ( ! defined( 'DONOTCACHEPAGE' ) ) {
			define( 'DONOTCACHEPAGE', true );
		}
		if ( ! defined( 'DONOTMINIFY' ) ) {
			define( 'DONOTMINIFY', true );
		}
		if ( ! defined( 'DONOTCDN' ) ) {
			define( 'DONOTCDN', true );
		}
	}
} );

/**
 * Enqueue frontend chat styles and compiled React bundle.
 */
add_action( 'wp_enqueue_scripts', function () {
	$theme_uri = wp_make_link_relative( get_template_directory_uri() );
	$theme_dir = get_template_directory();

	wp_enqueue_style(
		'liquid-chat-fonts',
		'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Vazirmatn:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap',
		array(),
		null
	);

	if ( file_exists( $theme_dir . '/assets/liquid-chat.css' ) ) {
		wp_enqueue_style(
			'liquid-chat-app',
			$theme_uri . '/assets/liquid-chat.css',
			array(),
			LIQUID_CHAT_VERSION
		);
	}

	if ( file_exists( $theme_dir . '/assets/liquid-chat.js' ) ) {
		wp_enqueue_script(
			'liquid-chat-app',
			$theme_uri . '/assets/liquid-chat.js',
			array(),
			LIQUID_CHAT_VERSION,
			true
		);

		wp_add_inline_script(
			'liquid-chat-app',
			'window.LIQUID_CHAT_CONFIG = ' . wp_json_encode( array(
				'proxyUrl' => wp_make_link_relative( rest_url( 'liquid-chat/v1/proxy' ) ),
			) ) . ';',
			'before'
		);
	}
} );

/**
 * Validate target URL to allow only public http/https endpoints (basic SSRF guard).
 */
function liquid_chat_is_safe_remote_url( $url ) {
	if ( ! is_string( $url ) || '' === trim( $url ) ) {
		return false;
	}

	$parts = wp_parse_url( $url );
	if ( empty( $parts['scheme'] ) || empty( $parts['host'] ) ) {
		return false;
	}

	$scheme = strtolower( $parts['scheme'] );
	if ( ! in_array( $scheme, array( 'http', 'https' ), true ) ) {
		return false;
	}

	$host = strtolower( trim( $parts['host'], '[]' ) );
	if ( 'localhost' === $host || '.local' === substr( $host, -6 ) ) {
		return false;
	}

	if ( filter_var( $host, FILTER_VALIDATE_IP ) ) {
		return false !== filter_var(
			$host,
			FILTER_VALIDATE_IP,
			FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE
		);
	}

	$ips = @gethostbynamel( $host );
	if ( is_array( $ips ) ) {
		foreach ( $ips as $ip ) {
			if ( false === filter_var( $ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE ) ) {
				return false;
			}
		}
	}

	return true;
}

/**
 * Register WordPress REST API proxy endpoint for AI providers.
 * API keys are passed per-request from the browser and are never logged or stored.
 */
add_action( 'rest_api_init', function () {
	register_rest_route( 'liquid-chat/v1', '/proxy', array(
		'methods'             => 'POST',
		'permission_callback' => '__return_true',
		'callback'            => 'liquid_chat_handle_proxy_request',
	) );
} );

/**
 * Forward API requests (including SSE token streaming) to upstream AI providers.
 */
function liquid_chat_handle_proxy_request( WP_REST_Request $request ) {
	$payload = $request->get_json_params();
	if ( ! is_array( $payload ) ) {
		return new WP_REST_Response( array( 'error' => 'Invalid JSON payload' ), 400 );
	}

	$url     = isset( $payload['url'] ) ? (string) $payload['url'] : '';
	$method  = isset( $payload['method'] ) ? strtoupper( (string) $payload['method'] ) : 'POST';
	$headers = isset( $payload['headers'] ) && is_array( $payload['headers'] ) ? $payload['headers'] : array();
	$body    = array_key_exists( 'body', $payload ) ? $payload['body'] : null;
	$stream  = ! empty( $payload['stream'] );

	if ( ! liquid_chat_is_safe_remote_url( $url ) ) {
		return new WP_REST_Response( array( 'error' => 'Invalid or disallowed target URL' ), 400 );
	}

	if ( ! in_array( $method, array( 'GET', 'POST' ), true ) ) {
		return new WP_REST_Response( array( 'error' => 'Unsupported HTTP method' ), 400 );
	}

	$curl_headers = array( 'Content-Type: application/json' );
	$wp_headers   = array( 'Content-Type' => 'application/json' );

	foreach ( $headers as $k => $v ) {
		$key = preg_replace( '/[^a-zA-Z0-9\-_]/', '', (string) $k );
		$val = str_replace( array( "\r", "\n" ), '', (string) $v );
		if ( '' !== $key ) {
			$curl_headers[]     = $key . ': ' . $val;
			$wp_headers[ $key ] = $val;
		}
	}

	$encoded_body = ( 'GET' !== $method && null !== $body ) ? wp_json_encode( $body ) : null;

	// Use cURL directly for true chunk-by-chunk SSE streaming without WordPress buffering.
	if ( $stream && function_exists( 'curl_init' ) ) {
		@set_time_limit( 0 );
		if ( function_exists( 'ini_set' ) ) {
			@ini_set( 'zlib.output_compression', '0' );
		}
		while ( ob_get_level() > 0 ) {
			@ob_end_clean();
		}

		$status_code   = 200;
		$content_type  = 'text/event-stream; charset=utf-8';
		$headers_sent  = false;
		$error_buffer  = '';

		$ch = curl_init( $url );
		curl_setopt( $ch, CURLOPT_CUSTOMREQUEST, $method );
		curl_setopt( $ch, CURLOPT_HTTPHEADER, $curl_headers );
		curl_setopt( $ch, CURLOPT_RETURNTRANSFER, false );
		curl_setopt( $ch, CURLOPT_FOLLOWLOCATION, false );
		curl_setopt( $ch, CURLOPT_TIMEOUT, 300 );
		curl_setopt( $ch, CURLOPT_CONNECTTIMEOUT, 30 );

		if ( null !== $encoded_body ) {
			curl_setopt( $ch, CURLOPT_POSTFIELDS, $encoded_body );
		}

		curl_setopt( $ch, CURLOPT_HEADERFUNCTION, function ( $curl, $header_line ) use ( &$status_code, &$content_type ) {
			$len = strlen( $header_line );
			if ( preg_match( '#^HTTP/\S+\s+(\d+)#i', $header_line, $m ) ) {
				$status_code = (int) $m[1];
			} elseif ( stripos( $header_line, 'Content-Type:' ) === 0 ) {
				$content_type = trim( substr( $header_line, 13 ) );
			}
			return $len;
		} );

		curl_setopt( $ch, CURLOPT_WRITEFUNCTION, function ( $curl, $chunk ) use ( &$status_code, &$content_type, &$headers_sent, &$error_buffer ) {
			if ( $status_code >= 400 ) {
				$error_buffer .= $chunk;
				return strlen( $chunk );
			}

			if ( ! $headers_sent ) {
				$headers_sent = true;
				status_header( $status_code );
				header( 'Content-Type: text/event-stream; charset=utf-8' );
				header( 'Cache-Control: no-cache, no-transform' );
				header( 'X-Accel-Buffering: no' );
			}

			echo $chunk;
			if ( function_exists( 'ob_flush' ) ) {
				@ob_flush();
			}
			flush();
			return strlen( $chunk );
		} );

		$ok       = curl_exec( $ch );
		$curl_err = curl_error( $ch );
		curl_close( $ch );

		if ( false === $ok && ! $headers_sent ) {
			return new WP_REST_Response(
				array( 'error' => array( 'message' => $curl_err ?: 'Failed to reach upstream provider' ) ),
				502
			);
		}

		if ( $status_code >= 400 ) {
			status_header( $status_code );
			header( 'Content-Type: ' . ( $content_type ?: 'application/json; charset=utf-8' ) );
			echo $error_buffer;
			exit;
		}

		exit;
	}

	// Non-streaming requests (e.g., API key validation).
	$args = array(
		'method'  => $method,
		'headers' => $wp_headers,
		'timeout' => 60,
	);
	if ( null !== $encoded_body ) {
		$args['body'] = $encoded_body;
	}

	$response = wp_remote_request( $url, $args );
	if ( is_wp_error( $response ) ) {
		return new WP_REST_Response(
			array( 'error' => array( 'message' => $response->get_error_message() ) ),
			502
		);
	}

	$code     = wp_remote_retrieve_response_code( $response );
	$res_type = wp_remote_retrieve_header( $response, 'content-type' ) ?: 'application/json; charset=utf-8';
	$res_body = wp_remote_retrieve_body( $response );

	status_header( $code ?: 200 );
	header( 'Content-Type: ' . $res_type );
	echo $res_body;
	exit;
}

/**
 * Load GitHub Auto-Updater ONLY inside the WordPress Admin Dashboard.
 * Never exposed or loaded on the public website frontend.
 */
if ( is_admin() ) {
	require_once get_template_directory() . '/inc/github-updater.php';
	new Liquid_Chat_GitHub_Updater(
		LIQUID_CHAT_GITHUB_USER,
		LIQUID_CHAT_GITHUB_REPO,
		LIQUID_CHAT_GITHUB_BRANCH
	);
}
