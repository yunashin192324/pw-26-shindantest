# 自動テスト（開発用・Apps Scriptには貼り付けません）

Google Apps Script の環境を模した簡易モック（`gas.js`）の上で、`Code.gs` / `InitSheet.gs` / `Javascript.html` を実際に動かして検証します。
Node.js（v18以上）で、リポジトリのこのフォルダから実行します。`e2e_*.js` は Playwright（Chromium）が必要です。

    TZ=Asia/Tokyo node t_perm.js      # 権限（一般・管理者・AL・マスタ）の総当たり／権限昇格のファジング
    TZ=Asia/Tokyo node t_matrix.js    # 全公開関数×全ロールの差分検査
    TZ=Asia/Tokyo node t_import_log.js # 取込履歴・取り消し・異動した人の重複・氏名の表記違い
    TZ=Asia/Tokyo node e2e_twin.js    # 実ブラウザで、条件が同じ2人のお客様の行を取り違えないか
    TZ=Asia/Tokyo node e2e_ops.js     # 実ブラウザで取込・取り消し・スタッフ編集を通し操作
    TZ=Asia/Tokyo node t_cc.js        # 同時編集の検知
    TZ=Asia/Tokyo node t_restore.js   # アーカイブから戻す
    TZ=Asia/Tokyo node t_timetravel.js# 日付をずらした表示・アーカイブの範囲
    TZ=Asia/Tokyo node e2e_perm.js    # 実ブラウザで権限ごとの画面表示

※ 一部のテストは、現在の日付を固定して実行します（モック内で `Date` を差し替え）。テストは配布用のzipには含めません。
