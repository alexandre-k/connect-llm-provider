# Publishing a release

`.github/workflows/publish.yml` stages each release on npm with
[npm trusted publishing](https://docs.npmjs.com/trusted-publishers) and
[staged publishing](https://docs.npmjs.com/staged-publishing). GitHub Actions proves to npm
which repository and workflow is sending the package (OIDC), so no npm token is stored in
the repository. The workflow can only stage a version: it goes public when a maintainer
approves it on npmjs.com with their two-factor code.

One-time setup on npmjs.com (the package already exists there):

1. Open the package's **Settings** on npmjs.com, find **Trusted Publisher** and pick
   **GitHub Actions**.
2. Fill in: organization or user `alexandre-k`, repository `connect-llm-provider`,
   workflow filename `publish.yml`, environment `npm`. Under the allowed actions, tick
   **npm stage** and leave **npm publish** unticked, as npm recommends. Save.
3. Optional, recommended by npm: under **Publishing access**, choose **Require two-factor
   authentication and disallow tokens**. Trusted publishing keeps working, since it uses no
   token.
4. Optional: in the GitHub repository, **Settings > Environments > npm**, add yourself as a
   required reviewer, so the workflow also waits for you before it stages anything.

Then, for each release:

1. Raise `version` in `package.json`, merge, and publish a GitHub release tagged `v` + that
   version (for example `v0.2.0`). The workflow runs the tests, checks that the tag matches
   and that the version isn't on npm yet, and stages it.
2. On npmjs.com, open the package's **Staged Packages** tab and select **Approve**. npm asks
   for your two-factor code, then the version is public. (Or run `npm stage list` and
   `npm stage approve <stage-id>` from your computer.)

From the Actions tab you can also run the workflow by hand; "dry run" (on by default) only
shows what would be staged. npm asks that a new trusted publisher be used within 2 days,
or set it up again. Staging needs npm 11.15.0 or later, which the workflow installs.

## Releases made by a workflow

`.github/workflows/release.yml` creates the GitHub release for you. When a push to `master`
changes `version` in `package.json` and there is no tag `v<version>` yet, it runs the tests,
tags that commit and publishes a release with notes GitHub writes from the merged pull
requests. You can also run it by hand from the Actions tab.

A release that a workflow creates doesn't start other workflows, so `publish.yml` doesn't
run on it by itself. To publish right after the release, set the repository variable
`PUBLISH_AFTER_RELEASE` to `true` (Settings > Secrets and variables > Actions > Variables).
The release workflow then starts `publish.yml` for the new tag, which still waits for the
approvals set up above.
