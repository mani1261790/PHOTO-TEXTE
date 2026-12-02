# 認証の公開条件

2026-12-02、新形式の保存済みパスワードを読めない古い認証コードの公開によってログイン500が発生した。
認証実装とテストをmain/devのリリース対象に含め、依存ライブラリ更新でも維持する。

- 保存形式 `scrypt$v1$16384$8$5$` と旧Better Auth形式の照合を維持する。既存ハッシュを読めない版へ戻さない。
- `tests/login-compatibility.test.ts` は実ログインrouteとcreateAuthを通し、独立に生成した保存済み新形式ハッシュでログイン200、誤パスワード400を検証する。
- PRとmain/devで全テスト・型・Cloudflareビルドを実行する。公開workflowも全テストと型チェック後にD1 migrationを適用する。
- 本番とdevはD1を共有する。両方の認証互換性を維持する。
- 公開後は `scripts/verify-auth-deployment.mjs` が使い捨て検証アカウントを作り、新形式保存・ログイン・セッション・誤パスワード拒否・不正Origin拒否・再設定ページを検証する。finallyで検証アカウントを削除する。メール送信や実ユーザーの認証情報は使わない。
- 本番はmainのDeploy PHOTO-TEXTE production workflowから公開する。未コミットのローカルコードから公開しない。

## 再設定メール

再設定は15分有効・一回限り・ハッシュ保存・変更後の全セッション失効を行う。
メール送信は未接続。`RESEND_API_KEY` と `AUTH_EMAIL_FROM` を設定するとResendへ接続する。
DNS認証とクリック/開封追跡の無効化を確認し、送信ドメイン限定のSending accessキーをWorker Secretへ保存する。
キーをソースやチャットに貼らない。実受信・リンク・パスワード変更の検証後に利用可能と報告する。
Cloudflare AUTH_EMAIL bindingを使う旧経路も保持するが、両方未設定ならRESET_PASSWORD_DISABLEDを返す。

本番の公開ドメインはGitHub runnerにCloudflareのBotチャレンジを返すため、CIは既存の同一Workerのworkers.dev URLへアクセスし、Originは公開ドメインを指定して認証を検証する。WAF設定は変更しない。公開ドメイン自体の到達性は別途確認する。
