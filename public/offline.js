/* Offline screen: retry as soon as the connection is back, and on the Try again button. */
function retry() {
  location.reload();
}
window.addEventListener('online', retry);
document.getElementById('retry')?.addEventListener('click', retry);
