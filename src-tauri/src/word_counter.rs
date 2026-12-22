//! Hummingbird's one piece of telemetry: a single shared total of words
//! dictated, shown on the README. A report is a number and nothing else: no
//! text, no id, no version.

use crate::managers::history::HistoryManager;
use anyhow::Result;
use log::debug;
use std::sync::{Arc, LazyLock};
use std::time::Duration;
use tauri::{AppHandle, Manager};

const URL: &str = "https://uhnvmozjjjgpgaltsbwz.supabase.co/rest/v1/rpc/report_hummingbird";

/// A publishable key: it can only add to and read the total.
const KEY: &str = "sb_publishable_0GmClbONuhRyEoH588ArXQ__IxXW3YS";

/// The database refuses bigger reports, so a backlog goes up in pieces.
const MAX_PER_REPORT: i64 = 5000;

const TIMEOUT: Duration = Duration::from_secs(10);

static CLIENT: LazyLock<reqwest::Client> = LazyLock::new(reqwest::Client::new);

/// Held while sending, so two dictations in a row don't report the same words.
static SENDING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// Where to report. Development builds stay out of the real total, unless
/// pointed at a server of their own.
fn url() -> Option<String> {
    if cfg!(debug_assertions) {
        std::env::var("HUMMINGBIRD_WORD_COUNTER_URL").ok()
    } else {
        Some(URL.to_string())
    }
}

/// Reports the words not reported yet, in the background. Failing is fine:
/// they stay unreported until the next dictation or launch.
pub fn report(app: &AppHandle) {
    let Some(url) = url() else { return };
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let _sending = SENDING.lock().await;
        let history = Arc::clone(&app.state::<Arc<HistoryManager>>());
        if let Err(e) = send(&history, &url).await {
            debug!("Word count not reported: {}", e);
        }
    });
}

async fn send(history: &HistoryManager, url: &str) -> Result<()> {
    loop {
        let words = history.unreported_words()?.min(MAX_PER_REPORT);
        if words <= 0 {
            return Ok(());
        }
        CLIENT
            .post(url)
            .header("apikey", KEY)
            .timeout(TIMEOUT)
            .json(&serde_json::json!({ "words": words }))
            .send()
            .await?
            .error_for_status()?;
        history.mark_words_reported(words)?;
    }
}
