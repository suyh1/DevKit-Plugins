# Plugin guides

See the [catalog](../../README.md) for packages and [Chinese guides](README.zh-CN.md) for detailed workflows.

## Large workspaces and data previews

- Back up the full configuration before upgrading Whiteboard. The first edit migrates existing data to separate board files. Restore the index, boards and screenshots from the same backup. Before downgrading, export new work and restore your pre-upgrade backup.
- The board library shows the last committed change in your local time. A new board starts at its creation time. Renaming a board, adding a mark, undoing a stroke or removing a mark updates that time. Saving the same name, migrating and restoring backups leave it unchanged. Older boards without a known update show their creation date when available.
- Fleet Radar shows history summaries and loads the selected scan on demand. On narrow screens, expand a dimension to see its hosts. Paging and filtering do not change the full report export.
- Database Workbench retrieves selected table definitions in batches. PostgreSQL previews retain the first 500 rows. Execution plans page through visible nodes. Select a slow node or an ancestor in the path to jump to it.
- Protocol Lab keeps a bounded preview for large SSE events and reports the full event size in bytes.
- In versions of DevKit with table previews, Excel Workbook Inspection initially shows up to 500 data rows and 40 columns. Load the full table to search all results. Copy and download keep their original scope.

## Background services and configuration

The scheduled jobs preview shows up to six occurrences in the next 48 years, including leap-day schedules. Edit and save an invalid schedule to resume automatic runs.

Protocol Lab retains up to 300 frames per endpoint, with a 4 MiB budget per endpoint and 16 MiB across endpoints. Open a frame to decode its first 64 KiB using the template that was active at capture time.

The Containers workspace can restore the previous Compose file. Scheduled jobs support second-level schedules and can run in the background. Host configuration ZIPs also contain saved database passwords and sensitive environment values. Restrict access to those backups.

**Scheduled jobs** show a confirmation before the desktop starts scheduling. After a first installation or repair from the command line, review the schedules and run `devkit plugin enable cron-jobs`. If a job is paused temporarily because saving failed, check the configuration directory and retry the pause before restarting.

Run `devkit plugin install task-search` to add content recognition, parameter parsing and local semantic matching to Overview, the tool library and global search. For a standalone server, run `node server/start.mjs --plugins install task-search` on the host. Signed-in visitors load the assets on demand. Keyword search remains available when the plugin is disabled.
