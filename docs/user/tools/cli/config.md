# foam config

Read or change your personal settings for the Foam CLI.

```
foam config get <key>
foam config set <key> <value>
```

These settings apply to you, not to one workspace. They are separate from the Foam settings in VS Code.

## Settings

| Key                 | Values            | Description                                        |
| ------------------- | ----------------- | -------------------------------------------------- |
| `telemetry.enabled` | `true` or `false` | Whether the CLI sends anonymous [[telemetry]] data |

## Examples

Turn telemetry off:

```bash
foam config set telemetry.enabled false
# telemetry.enabled = false (/home/me/.config/foam/config.json)
```

The path in brackets is the file where the setting is saved. Foam creates it if needed.

Check the current value:

```bash
foam config get telemetry.enabled
# false
```

If you haven't chosen a value yet, this prints `(not set)`.

The `FOAM_TELEMETRY` environment variable takes priority over this setting, and `foam config get` doesn't take it into account.

[telemetry]: ../telemetry.md 'Telemetry'
