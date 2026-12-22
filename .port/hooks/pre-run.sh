#!/bin/bash
# Port pre-run hook
# Runs before 'port run <port> -- <command...>' starts the host process
#
# Available environment variables:
#   PORT_ROOT_PATH     - Absolute path to the main repository root
#   PORT_WORKTREE_PATH - Absolute path to the current worktree
#   PORT_BRANCH        - The branch name (sanitized)
#   PORT_DOMAIN        - Configured domain suffix (for example: port)
#   PORT_LOGICAL_PORT  - The port users access via <branch>.<domain>:PORT
#   PORT_ACTUAL_PORT   - The ephemeral local port assigned to the process
#   PORT_ENV_FILE      - Append KEY=VALUE lines here to override command env
#
# Exit non-zero to abort the host process before it starts.
#
# Example: point DATABASE_URL at this worktree's routed database host
#   if [ -n "${DATABASE_URL:-}" ]; then
#     echo "DATABASE_URL=${DATABASE_URL/localhost:5432/$PORT_BRANCH.$PORT_DOMAIN:5432}" >> "$PORT_ENV_FILE"
#   fi

# Uncomment and customize below:
# echo "Preparing run env for $PORT_BRANCH..."
