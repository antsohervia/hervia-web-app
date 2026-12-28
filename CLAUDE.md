@AGENTS.md

# Base de données

- **Pour consulter la structure (tables, colonnes, fonctions, policies RLS) ou les données, interroger directement la base via le MCP Supabase** (`list_tables`, `execute_sql`, `list_extensions`…) au lieu de reconstituer l'état à partir des fichiers de migration. Le MCP est en lecture seule : les modifications de schéma passent toujours par une nouvelle migration.
