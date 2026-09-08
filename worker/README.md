# slopfiles Worker

Private, single-user file uploader deployed at `https://slopfiles.lambdacurry.dev`.

Files are stored in the `slopfiles` Cloudflare R2 bucket. Uploads and deletes require
the `UPFILE_API_KEY` Worker secret; object URLs are public and immutable.

## Development

```sh
npm install
npm run check
npm run deploy
```

Rotate the upload key interactively with:

```sh
npx wrangler secret put UPFILE_API_KEY
```

Public uploads are limited to 100 MB. The service deliberately omits upstream's
public signup, billing, email, private-file, expiring-file, and account features.
