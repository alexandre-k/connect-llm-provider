# Publishing a release

`.github/workflows/publish.yml` publishes each release to npm with
[npm trusted publishing](https://docs.npmjs.com/trusted-publishers). GitHub Actions proves
to npm which repository and workflow is publishing (OIDC), so no npm token is stored in the
repository and no one-time code is asked for. npm adds a provenance statement on its own.
The publish job waits for a required reviewer's approval in GitHub before it runs.

One-time setup:

1. In the GitHub repository, open **Settings > Environments**, open **npm** (or create it
   with that name), tick **Required reviewers**, add yourself and save. Without a reviewer
   there, a release publishes as soon as its tests pass.
2. On npmjs.com, open the package's **Settings**, find **Trusted Publisher** and pick
   **GitHub Actions**. Fill in: organization or user `alexandre-k`, repository
   `connect-llm-provider`, workflow filename `publish.yml`, environment `npm`. Under the
   allowed actions, tick **npm publish**. npm marks it "not recommended" because it lets the
   workflow publish without a 2FA code; the required reviewer in step 1 is the check
   instead. Save.
3. Optional, recommended by npm: under **Publishing access**, choose **Require two-factor
   authentication and disallow tokens**. Trusted publishing keeps working, since it uses no
   token.

Then, for each release:

1. Raise `version` in `package.json`, merge, and publish a GitHub release tagged `v` + that
   version (for example `v0.2.0`). The workflow runs the tests and checks that the tag
   matches and that the version isn't on npm yet.
2. In the run on the **Actions** tab, select **Review deployments**, tick **npm** and
   select **Approve and deploy**. The version is then published.

From the Actions tab you can also run the workflow by hand; "dry run" (on by default) only
runs the checks and shows what would be published. npm asks that a new trusted publisher be
used within 2 days, or set it up again.

## Releases made by a workflow

`.github/workflows/release.yml` creates the GitHub release for you. When a push to `master`
changes `version` in `package.json` and there is no tag `v<version>` yet, it runs the tests,
tags that commit and publishes a release with notes GitHub writes from the merged pull
requests. You can also run it by hand from the Actions tab.

A release that a workflow creates doesn't start other workflows, so `publish.yml` doesn't
run on it by itself. To publish right after the release, set the repository variable
`PUBLISH_AFTER_RELEASE` to `true` (Settings > Secrets and variables > Actions > Variables).
The release workflow then starts `publish.yml` for the new tag, which still waits for the
required reviewer set up above.
