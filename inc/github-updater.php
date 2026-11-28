<?php
/**
 * Admin-only GitHub Auto-Updater for Liquid Chat AI theme.
 * Integrates with WordPress native Theme Updates AND provides a dedicated Dashboard page
 * to check and install updates automatically from GitHub without manual ZIP uploads.
 */

if ( ! defined( 'ABSPATH' ) || ! is_admin() ) {
	exit;
}

class Liquid_Chat_GitHub_Updater {
	private $github_user;
	private $github_repo;
	private $branch;
	private $theme_slug;
	private $current_version;
	private $transient_key = 'liquid_chat_github_release_info';
	private $commit_option = 'liquid_chat_installed_commit';

	public function __construct( $github_user, $github_repo, $branch = 'main' ) {
		$this->github_user     = $github_user;
		$this->github_repo     = $github_repo;
		$this->branch          = $branch;
		$this->theme_slug      = get_template();
		$this->current_version = wp_get_theme( $this->theme_slug )->get( 'Version' ) ?: '1.0.0';

		add_filter( 'pre_set_site_transient_update_themes', array( $this, 'inject_theme_update' ) );
		add_filter( 'upgrader_source_selection', array( $this, 'fix_github_folder_name' ), 10, 4 );
		add_action( 'admin_menu', array( $this, 'register_admin_menu' ) );
		add_action( 'admin_init', array( $this, 'handle_admin_actions' ) );
	}

	/**
	 * Fetch latest version, commit info, and ZIP package URL from GitHub.
	 */
	private function get_remote_info( $force_refresh = false ) {
		if ( ! $force_refresh ) {
			$cached = get_transient( $this->transient_key );
			if ( is_array( $cached ) ) {
				return $cached;
			}
		}

		$info = array(
			'version'        => $this->current_version,
			'package_url'    => sprintf(
				'https://github.com/%s/%s/archive/refs/heads/%s.zip',
				$this->github_user,
				$this->github_repo,
				$this->branch
			),
			'release_url'    => sprintf( 'https://github.com/%s/%s', $this->github_user, $this->github_repo ),
			'commit_sha'     => '',
			'commit_message' => '',
			'commit_date'    => '',
			'error'          => '',
		);

		$api_headers = array(
			'Accept'     => 'application/vnd.github+json',
			'User-Agent' => 'WordPress-LiquidChat-Updater',
		);

		// 1. Check latest GitHub Release (if available).
		$release_res = wp_remote_get(
			sprintf( 'https://api.github.com/repos/%s/%s/releases/latest', $this->github_user, $this->github_repo ),
			array( 'headers' => $api_headers, 'timeout' => 15 )
		);

		if ( ! is_wp_error( $release_res ) && 200 === wp_remote_retrieve_response_code( $release_res ) ) {
			$release_data = json_decode( wp_remote_retrieve_body( $release_res ), true );
			if ( ! empty( $release_data['tag_name'] ) ) {
				$info['version'] = ltrim( (string) $release_data['tag_name'], 'vV' );
				if ( ! empty( $release_data['zipball_url'] ) ) {
					$info['package_url'] = $release_data['zipball_url'];
				}
				if ( ! empty( $release_data['html_url'] ) ) {
					$info['release_url'] = $release_data['html_url'];
				}
			}
		}

		// 2. Also inspect raw style.css on branch in case updates are pushed directly without creating a Release.
		$style_res = wp_remote_get(
			sprintf(
				'https://raw.githubusercontent.com/%s/%s/%s/style.css?t=%d',
				$this->github_user,
				$this->github_repo,
				$this->branch,
				time()
			),
			array( 'timeout' => 15 )
		);

		if ( ! is_wp_error( $style_res ) && 200 === wp_remote_retrieve_response_code( $style_res ) ) {
			$style_body = wp_remote_retrieve_body( $style_res );
			if ( preg_match( '/^\s*Version:\s*([^\r\n]+)/mi', $style_body, $matches ) ) {
				$branch_version = trim( $matches[1] );
				if ( version_compare( $branch_version, $info['version'], '>' ) ) {
					$info['version']     = $branch_version;
					$info['package_url'] = sprintf(
						'https://github.com/%s/%s/archive/refs/heads/%s.zip',
						$this->github_user,
						$this->github_repo,
						$this->branch
					);
				}
			}
		} elseif ( is_wp_error( $style_res ) ) {
			$info['error'] = $style_res->get_error_message();
		}

		// 3. Fetch latest commit metadata on the target branch.
		$commit_res = wp_remote_get(
			sprintf(
				'https://api.github.com/repos/%s/%s/commits/%s',
				$this->github_user,
				$this->github_repo,
				$this->branch
			),
			array( 'headers' => $api_headers, 'timeout' => 15 )
		);

		if ( ! is_wp_error( $commit_res ) && 200 === wp_remote_retrieve_response_code( $commit_res ) ) {
			$commit_data = json_decode( wp_remote_retrieve_body( $commit_res ), true );
			if ( ! empty( $commit_data['sha'] ) ) {
				$info['commit_sha']     = substr( (string) $commit_data['sha'], 0, 7 );
				$info['commit_message'] = isset( $commit_data['commit']['message'] )
					? strtok( (string) $commit_data['commit']['message'], "\n" )
					: '';
				$info['commit_date']    = isset( $commit_data['commit']['committer']['date'] )
					? (string) $commit_data['commit']['committer']['date']
					: '';
			}
		}

		set_transient( $this->transient_key, $info, 10 * MINUTE_IN_SECONDS );
		return $info;
	}

	/**
	 * Hook into WordPress native theme update checks.
	 */
	public function inject_theme_update( $transient ) {
		if ( empty( $transient->checked ) ) {
			return $transient;
		}

		$remote = $this->get_remote_info();
		if ( ! empty( $remote['version'] ) && version_compare( $remote['version'], $this->current_version, '>' ) ) {
			$transient->response[ $this->theme_slug ] = array(
				'theme'       => $this->theme_slug,
				'new_version' => $remote['version'],
				'url'         => $remote['release_url'],
				'package'     => $remote['package_url'],
			);
		}

		return $transient;
	}

	/**
	 * Rename GitHub's extracted ZIP directory (e.g. AI-main) to match the active theme folder.
	 */
	public function fix_github_folder_name( $source, $remote_source, $upgrader, $hook_extra = array() ) {
		global $wp_filesystem;

		if ( ! ( $upgrader instanceof Theme_Upgrader ) || ! $wp_filesystem ) {
			return $source;
		}

		// Verify this package actually belongs to Liquid Chat AI before renaming.
		$style_file = trailingslashit( $source ) . 'style.css';
		if ( ! $wp_filesystem->exists( $style_file ) ) {
			return $source;
		}

		$style_contents = $wp_filesystem->get_contents( $style_file );
		if ( false === strpos( $style_contents, 'Theme Name: Liquid Chat AI' ) ) {
			return $source;
		}

		$desired_dir = untrailingslashit( trailingslashit( $remote_source ) . $this->theme_slug );
		$clean_src   = untrailingslashit( $source );

		if ( $clean_src === $desired_dir ) {
			return $source;
		}

		if ( $wp_filesystem->exists( $desired_dir ) ) {
			$wp_filesystem->delete( $desired_dir, true );
		}

		if ( $wp_filesystem->move( $clean_src, $desired_dir ) ) {
			return trailingslashit( $desired_dir );
		}

		return $source;
	}

	/**
	 * Register Dashboard-only menu item for theme updates.
	 */
	public function register_admin_menu() {
		add_menu_page(
			'آپدیت قالب چت AI',
			'آپدیت قالب چت',
			'update_themes',
			'liquid-chat-updater',
			array( $this, 'render_admin_page' ),
			'dashicons-update',
			61
		);
	}

	/**
	 * Handle Check & Install Update actions from the Dashboard page.
	 */
	public function handle_admin_actions() {
		if ( ! isset( $_POST['liquid_chat_action'] ) || ! current_user_can( 'update_themes' ) ) {
			return;
		}

		check_admin_referer( 'liquid_chat_updater_nonce' );
		$action = sanitize_text_field( wp_unslash( $_POST['liquid_chat_action'] ) );

		if ( 'check_update' === $action ) {
			delete_transient( $this->transient_key );
			$this->get_remote_info( true );
			wp_safe_redirect( add_query_arg( array( 'page' => 'liquid-chat-updater', 'checked' => '1' ), admin_url( 'admin.php' ) ) );
			exit;
		}

		if ( 'run_update' === $action ) {
			$result = $this->perform_github_update();
			$status = is_wp_error( $result ) ? 'error' : 'updated';
			$msg    = is_wp_error( $result ) ? rawurlencode( $result->get_error_message() ) : '';
			wp_safe_redirect(
				add_query_arg(
					array(
						'page'   => 'liquid-chat-updater',
						'status' => $status,
						'msg'    => $msg,
					),
					admin_url( 'admin.php' )
				)
			);
			exit;
		}
	}

	/**
	 * Download and install the latest theme ZIP directly from GitHub via Theme_Upgrader.
	 */
	private function perform_github_update() {
		require_once ABSPATH . 'wp-admin/includes/class-wp-upgrader.php';
		require_once ABSPATH . 'wp-admin/includes/file.php';
		require_once ABSPATH . 'wp-admin/includes/theme.php';

		$remote = $this->get_remote_info( true );
		if ( ! empty( $remote['error'] ) ) {
			return new WP_Error( 'github_fetch_failed', $remote['error'] );
		}

		// Inject package URL into update_themes transient so Theme_Upgrader::upgrade() works seamlessly even for main-branch updates.
		$transient = get_site_transient( 'update_themes' );
		if ( ! is_object( $transient ) ) {
			$transient = new stdClass();
		}
		if ( ! isset( $transient->response ) || ! is_array( $transient->response ) ) {
			$transient->response = array();
		}

		$transient->response[ $this->theme_slug ] = array(
			'theme'       => $this->theme_slug,
			'new_version' => $remote['version'],
			'url'         => $remote['release_url'],
			'package'     => $remote['package_url'],
		);
		set_site_transient( 'update_themes', $transient );

		$skin     = new Automatic_Upgrader_Skin();
		$upgrader = new Theme_Upgrader( $skin );
		$upgraded = $upgrader->upgrade( $this->theme_slug );

		if ( is_wp_error( $upgraded ) ) {
			return $upgraded;
		}

		if ( false === $upgraded ) {
			$errors = $skin->get_errors();
			if ( is_wp_error( $errors ) && $errors->has_errors() ) {
				return $errors;
			}
			return new WP_Error( 'upgrade_failed', 'به‌روزرسانی انجام نشد. دسترسی نوشتن پوشه wp-content/themes را بررسی کنید.' );
		}

		if ( ! empty( $remote['commit_sha'] ) ) {
			update_option( $this->commit_option, $remote['commit_sha'] );
		}
		delete_transient( $this->transient_key );
		wp_clean_themes_cache();
		wp_cache_flush();
		if ( function_exists( 'w3tc_flush_all' ) ) {
			w3tc_flush_all();
		}

		return true;
	}

	/**
	 * Render the Dashboard update panel (visible ONLY inside wp-admin).
	 */
	public function render_admin_page() {
		$remote            = $this->get_remote_info();
		$installed_commit  = get_option( $this->commit_option, '' );
		$has_version_up    = version_compare( $remote['version'], $this->current_version, '>' );
		$has_commit_change = ! empty( $remote['commit_sha'] ) && $remote['commit_sha'] !== $installed_commit;
		$has_update        = $has_version_up || $has_commit_change;

		$status = isset( $_GET['status'] ) ? sanitize_text_field( wp_unslash( $_GET['status'] ) ) : '';
		$msg    = isset( $_GET['msg'] ) ? sanitize_text_field( wp_unslash( $_GET['msg'] ) ) : '';
		$checked = isset( $_GET['checked'] );
		?>
		<div class="wrap" style="max-width: 720px;">
			<h1>به‌روزرسانی خودکار قالب Liquid Chat AI</h1>
			<p>این صفحه فقط در پیشخوان وردپرس نمایش داده می‌شود و با یک کلیک قالب را مستقیماً از مخزن گیت‌هاب شما به‌روزرسانی می‌کند.</p>

			<?php if ( 'updated' === $status ) : ?>
				<div class="notice notice-success is-dismissible">
					<p><strong>قالب با موفقیت از گیت‌هاب آپدیت شد!</strong> آخرین تغییرات بدون نیاز به آپلود دستی اعمال شدند.</p>
				</div>
			<?php elseif ( 'error' === $status ) : ?>
				<div class="notice notice-error is-dismissible">
					<p><strong>خطا در آپدیت:</strong> <?php echo esc_html( $msg ?: 'خطای ناشناخته' ); ?></p>
				</div>
			<?php elseif ( $checked ) : ?>
				<div class="notice notice-info is-dismissible">
					<p>وضعیت مخزن گیت‌هاب بررسی شد.</p>
				</div>
			<?php endif; ?>

			<?php if ( ! empty( $remote['error'] ) ) : ?>
				<div class="notice notice-warning">
					<p>خطا در ارتباط با گیت‌هاب: <?php echo esc_html( $remote['error'] ); ?></p>
				</div>
			<?php endif; ?>

			<div class="card" style="max-width: 100%; padding: 20px; margin-top: 16px;">
				<table class="widefat striped" style="border: none;">
					<tbody>
						<tr>
							<th style="width: 200px;">نسخه فعلی نصب‌شده</th>
							<td><code><?php echo esc_html( $this->current_version ); ?></code> <?php if ( $installed_commit ) echo ' (کامیت: <code>' . esc_html( $installed_commit ) . '</code>)'; ?></td>
						</tr>
						<tr>
							<th>آخرین نسخه در گیت‌هاب</th>
							<td>
								<code><?php echo esc_html( $remote['version'] ); ?></code>
								<?php if ( $has_version_up ) : ?>
									<span style="color: #d63638; font-weight: 600; margin-inline-start: 8px;">نسخه جدید موجود است!</span>
								<?php elseif ( $has_commit_change ) : ?>
									<span style="color: #2271b1; font-weight: 600; margin-inline-start: 8px;">کامیت جدید در مخزن وجود دارد</span>
								<?php else : ?>
									<span style="color: #00a32a; font-weight: 600; margin-inline-start: 8px;">شما روی آخرین نسخه هستید</span>
								<?php endif; ?>
							</td>
						</tr>
						<?php if ( ! empty( $remote['commit_sha'] ) ) : ?>
						<tr>
							<th>آخرین کامیت گیت‌هاب</th>
							<td>
								<code><?php echo esc_html( $remote['commit_sha'] ); ?></code>
								<?php if ( ! empty( $remote['commit_message'] ) ) : ?>
									— <?php echo esc_html( $remote['commit_message'] ); ?>
								<?php endif; ?>
							</td>
						</tr>
						<?php endif; ?>
						<tr>
							<th>مخزن گیت‌هاب</th>
							<td><a href="<?php echo esc_url( $remote['release_url'] ); ?>" target="_blank" rel="noopener noreferrer"><?php echo esc_html( $this->github_user . '/' . $this->github_repo ); ?> (<?php echo esc_html( $this->branch ); ?>)</a></td>
						</tr>
						<tr>
							<th>پوشه قالب روی هاست</th>
							<td><code>wp-content/themes/<?php echo esc_html( $this->theme_slug ); ?></code></td>
						</tr>
					</tbody>
				</table>

				<div style="display: flex; gap: 12px; margin-top: 20px; flex-wrap: wrap;">
					<form method="post">
						<?php wp_nonce_field( 'liquid_chat_updater_nonce' ); ?>
						<input type="hidden" name="liquid_chat_action" value="check_update" />
						<button type="submit" class="button button-secondary">بررسی نسخه جدید از گیت‌هاب</button>
					</form>

					<form method="post">
						<?php wp_nonce_field( 'liquid_chat_updater_nonce' ); ?>
						<input type="hidden" name="liquid_chat_action" value="run_update" />
						<button type="submit" class="button button-primary">
							<?php echo $has_update ? 'دریافت و نصب خودکار آپدیت از گیت‌هاب' : 'آپدیت مجدد از آخرین نسخه گیت‌هاب'; ?>
						</button>
					</form>
				</div>
			</div>
		</div>
		<?php
	}
}
