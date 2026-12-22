use axum::{Router, middleware::from_fn};

use super::AppState;
use crate::auth::csrf;

/// Wrap an area's routes so every non-GET request needs the CSRF header. Call as the LAST step of `routes()`.
pub fn csrf_guarded(r: Router<AppState>) -> Router<AppState> {
    r.route_layer(from_fn(csrf::require))
}
