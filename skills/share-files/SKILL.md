---
name: share-files
description: Upload local images, videos, screenshots, recordings, documents, archives, and other artifacts to a durable public URL. Use whenever Codex needs to attach or share a local file in a pull request, issue, review, chat response, or message to the user instead of returning a machine-local path.
---

# Share Files

Use the Lambda Curry Upfile service whenever a local artifact needs to be visible outside the current machine.

1. Confirm the file does not contain secrets or private information. Uploaded files are public and permanent unless explicitly deleted.
2. Upload it and request machine-readable output:

   ```sh
   npx --yes @lambdacurry/upfile@latest <path> --json
   ```

3. Read the public URL from the JSON response and verify it is reachable:

   ```sh
   curl --fail --silent --output /dev/null <url>
   ```

4. Use the public URL in the pull request, issue, review, or response:
   - Images: `![description](<url>)`
   - Other files: `[descriptive filename](<url>)`
   - Use a bare URL only when that is more useful to the user.

If authentication has not been configured, use an `UPFILE_API_KEY` environment variable or configure the machine once:

```sh
npx --yes @lambdacurry/upfile@latest config set api-key <key>
```

Never include the API key in a response, commit, pull request, issue, or uploaded file.
