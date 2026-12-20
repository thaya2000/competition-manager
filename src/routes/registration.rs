use axum::Router;

use super::{AppState, guard::csrf_guarded};

pub fn routes() -> Router<AppState> {
    csrf_guarded(Router::new())
}
