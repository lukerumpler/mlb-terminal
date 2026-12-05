# Expo design tokens and GitHub Actions deployment

## Sync Expo colors into the Vite app

The Expo app's canonical colors are in `theme.config.js`. `lib/_core/theme.ts` imports that file to build the app's light and dark palettes, so edit that source rather than copying values into the web app by hand.

1. Make sure both projects are available on the same machine (or CI runner). The migration script accepts an absolute or relative path to the Expo `theme.config.js`.
2. From the Vite repository root, run:

   ```bash
   node scripts/sync-expo-design-tokens.mjs /path/to/skipbaseball/theme.config.js
   ```

   For this workspace, the command is `node scripts/sync-expo-design-tokens.mjs /home/ubuntu/skipbaseball/theme.config.js`.

3. The script validates every color has light and dark hex values, then generates `client/src/expo-design-tokens.generated.css` and adds its import to `client/src/index.css`. It does not replace the Vite app's existing `--primary`, `--background`, chart, or sidebar tokens; the Expo tokens are additive.
4. Use utilities such as `bg-expo-primary`, `text-expo-foreground`, and `border-expo-border` in React components. The generated tokens use `.dark` for dark mode, matching the existing Vite selector convention.
5. After changing Expo tokens, rerun the command. To verify without writing files, run:

   ```bash
   node scripts/sync-expo-design-tokens.mjs /path/to/skipbaseball/theme.config.js --check
   ```

6. Run `pnpm lint`, `pnpm check`, `pnpm test`, and `pnpm build`, then review the generated diff and visual contrast in both light and dark modes before merging.

The first migration syncs the current nine Expo color tokens. Spacing, typography, and radius are not invented or silently mapped: add them to Expo's shared token source and extend the generator only when there are real source values to migrate.

## Enable GitHub Actions production deployment

The workflow is `.github/workflows/deploy-vercel.yml`. It runs lint, typecheck, tests, the Vercel production build, and deploys the prebuilt output on pushes to `main`. Manual dispatch is also restricted to `main`.

1. In GitHub repository **Settings → Secrets and variables → Actions**, add these repository secrets: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, and `VERCEL_PROJECT_ID`. Obtain the IDs from the correct Vercel team/project; do not put token values in source control.
2. This Vercel project already has Git-based deployments enabled. Do not run both deploy paths: before merging/enabling this workflow, disable automatic Git deployments by setting `"git": { "deploymentEnabled": false }` in `vercel.json` (or leave this workflow unmerged and keep the native Vercel integration). Otherwise one push can trigger two production builds/deployments.
   Vercel's [external CI/CD pipeline guide](https://vercel.com/docs/git/external-pipelines) confirms the three required variables and the Git deployment setting.
3. Once secrets are in place and the deployment path is chosen, merge the workflow to `main`. Watch the GitHub Actions run and the resulting deployment in Vercel. `workflow_dispatch` can be used for a deliberate manual run from `main`.
4. This workflow deploys only after checks pass; a failed check prevents the Vercel deployment step from running. A feature-branch push does not trigger the `main` deployment.

The workflow deploys on pushes to `main`; do not merge it until the required Vercel secrets are configured and the duplicate Git integration path is resolved.
