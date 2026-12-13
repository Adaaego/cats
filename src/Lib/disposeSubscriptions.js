// A failed listener cleanup must not prevent the remaining listeners from stopping.
// Keep the original error visible in the console for SDK troubleshooting.
export function disposeSubscriptions(...subscriptions) {
  for (const unsubscribe of subscriptions) {
    try {
      unsubscribe?.();
    } catch (error) {
      console.error("Unable to detach Firestore subscription:", error);
    }
  }
}
