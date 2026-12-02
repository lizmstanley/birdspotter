# CBC local database server

Keeps [CBC Circle Manager](https://lizstanley.com/birdspotter/cbc/manager/)'s data in a folder on your computer instead of in one browser. Your circles survive clearing browser data, every browser on the computer sees the same data, and `psql` or any Postgres tool can read and edit it.

It runs [PGlite](https://pglite.dev) (Postgres), listens on `127.0.0.1` only, and sends nothing anywhere else.

## Start it

Download the program for your computer from the [latest server release](https://github.com/lizmstanley/birdspotter/releases?q=cbc-local-db&expanded=true). It needs nothing else installed. These downloads are not signed, so the first start takes one extra step:

| Computer | Download | First start |
| --- | --- | --- |
| Windows | `cbc-local-db-windows-x64.exe` | If Windows says it protected your PC, click **More info**, then **Run anyway**. |
| Mac with Apple Silicon | `cbc-local-db-macos-arm64` | In Terminal, in the download folder, run `chmod +x cbc-local-db-macos-arm64` and `xattr -d com.apple.quarantine cbc-local-db-macos-arm64` once. |
| Intel Mac | `cbc-local-db-macos-x64` | The same two commands with `cbc-local-db-macos-x64`. |
| Linux | `cbc-local-db-linux-x64`, or `cbc-local-db-linux-arm64` on ARM | Run `chmod +x` on the file once. |

Then start it from a terminal in the download folder: `./cbc-local-db-macos-arm64` on a Mac, `.\cbc-local-db-windows-x64.exe` on Windows.

With Node.js 22.18 or later, this works too:

```sh
npx @lizmstanley/cbc-local-db
```

Both open the same data folder and take the same options.

Leave the terminal open while you use the app. Press Ctrl+C to stop.

It prints an address and a token. In CBC Circle Manager, open the Help tab, find **Where your data lives**, choose **Local database server**, enter both, and click **Switch**. Keep **Copy my circles** checked the first time to bring your circles from the browser.

Chrome and Edge ask whether the site may reach devices on your local network; Firefox may ask too. Allow it. Safari blocks a web page from reaching the server, so use Chrome, Edge, or Firefox.

## Options

| Flag | Env var | Default | Does |
| --- | --- | --- | --- |
| `--data-dir` | `CBC_DB_DIR` | `~/cbc-local-db` | Folder for the database (`pgdata/`) and the token (`token`) |
| `--port` | `CBC_DB_PORT` | `5480` | Port the app calls |
| `--pg-port` | `CBC_DB_PG_PORT` | `5481` | Port for `psql` and other Postgres tools |

A changed `--port` changes the address you enter in the app.

## psql and other tools

```sh
psql postgresql://postgres@127.0.0.1:5481/postgres
```

DBeaver, pgAdmin, and other tools take the same address, with no password. The app owns the `public` schema: put tables of your own in another schema. When the app first opens an empty folder, it clears `public` before it builds its tables. While a transaction you began there is open, the app waits for it, and after 10 seconds tells you another tool holds the database. End it with `COMMIT` or `ROLLBACK`.

## Security

- Every call from the app needs the token. The server makes it on first start and saves it in the data folder, readable only by you. Delete the `token` file to get a new one.
- Only the CBC Circle Manager site may call it from a browser.
- The `psql` port has no password, like a local Postgres set to trust: any program on this computer can reach it while the server runs.

## License

PolyForm Noncommercial 1.0.0.
