<?php
/**
 * Main template for Liquid Chat AI.
 * Renders only the clean full-screen AI chat interface on the frontend.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}
?><!doctype html>
<html <?php language_attributes(); ?>>
<head>
	<meta charset="<?php bloginfo( 'charset' ); ?>" />
	<meta name="viewport" content="width=device-width, initial-scale=1.0" />
	<style>
		html, body { margin: 0; padding: 0; background: #0f172a; color: #f3f4f6; font-family: system-ui, -apple-system, sans-serif; }
		#lc-boot-fallback { min-height: 60vh; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 8px; opacity: 0.75; font-size: 14px; padding: 24px; text-align: center; }
	</style>
	<?php wp_head(); ?>
</head>
<body <?php body_class(); ?>>
<?php wp_body_open(); ?>
<div id="root">
	<div id="lc-boot-fallback">Loading Liquid Chat...</div>
</div>
<script>
window.addEventListener('error', function (e) {
	var el = document.getElementById('lc-boot-fallback');
	if (el && e && e.message) {
		el.style.color = '#f87171';
		el.textContent = 'Chat load error: ' + e.message;
	}
});
</script>
<?php wp_footer(); ?>
</body>
</html>
