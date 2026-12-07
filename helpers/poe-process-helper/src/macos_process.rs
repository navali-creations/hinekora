//! Classify native clients by their executable and enclosing app bundle. Window
//! enumeration on macOS would introduce Screen Recording permission prompts.
use crate::poe_process::{PoeGame, POE1_WINDOW_TITLE, POE2_WINDOW_TITLE};

pub(crate) fn classify_client_path(path: &str) -> Option<(PoeGame, &str, &'static str)> {
    let (bundle, executable) = path.rsplit_once("/Contents/MacOS/")?;
    let bundle = bundle.rsplit('/').next()?;
    let game = match (bundle, executable) {
        ("PathOfExileClient.app" | "Path of Exile.app", "PathOfExileClient" | "PathOfExile") => {
            PoeGame::Poe1
        }
        (
            "PathOfExile2Client.app" | "Path of Exile 2.app" | "PathOfExile2.app",
            "PathOfExile2Client" | "PathOfExile2" | "PathOfExileClient" | "PathOfExile",
        ) => PoeGame::Poe2,
        _ => return None,
    };
    let title = match game {
        PoeGame::Poe1 => POE1_WINDOW_TITLE,
        PoeGame::Poe2 => POE2_WINDOW_TITLE,
    };
    Some((game, executable, title))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_native_clients_in_standalone_and_steam_locations() {
        for prefix in [
            "/Applications",
            "/Users/exile/Library/Application Support/Steam/steamapps/common/Path of Exile",
        ] {
            assert_eq!(
                classify_client_path(&format!(
                    "{prefix}/PathOfExileClient.app/Contents/MacOS/PathOfExileClient"
                )),
                Some((PoeGame::Poe1, "PathOfExileClient", POE1_WINDOW_TITLE)),
            );
        }
        assert_eq!(
            classify_client_path("/Volumes/Games/Path of Exile 2.app/Contents/MacOS/PathOfExile"),
            Some((PoeGame::Poe2, "PathOfExile", POE2_WINDOW_TITLE)),
        );
        assert_eq!(
            classify_client_path(
                "/Applications/PathOfExile2Client.app/Contents/MacOS/PathOfExile2Client"
            ),
            Some((PoeGame::Poe2, "PathOfExile2Client", POE2_WINDOW_TITLE)),
        );
    }

    #[test]
    fn rejects_launchers_helpers_wine_and_unrelated_bundles() {
        for path in [
            "/Applications/PathOfExileClient.app/Contents/MacOS/PathOfExileLauncher",
            "/Applications/PathOfExileClient.app/Contents/MacOS/CrashReporter",
            "/Applications/Other.app/Contents/MacOS/PathOfExileClient",
            "/Applications/PathOfExileClient.app/Contents/MacOS/PathOfExile2Client",
            "/Applications/PathOfExileClient.app/Contents/MacOS/nested/PathOfExileClient",
            "/Games/PathOfExile.exe",
            "PathOfExileClient",
        ] {
            assert_eq!(classify_client_path(path), None, "{path}");
        }
    }
}
