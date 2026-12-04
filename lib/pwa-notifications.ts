const SNACKBAR_EVENT = "mangamanhwa:snackbar";

export function notifyPwaSnackbar(message: string) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SNACKBAR_EVENT, { detail: message }));
  }
}

export function pwaSnackbarEventName() {
  return SNACKBAR_EVENT;
}
