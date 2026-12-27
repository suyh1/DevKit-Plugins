/** OpsEditor locks the fieldset until the directory picker has returned. */
export function focusEditorField(field: HTMLInputElement | null) {
  if (!field) return;
  const group = field.closest('fieldset');
  if (!group?.disabled) {
    field.focus();
    return;
  }
  const unlock = new MutationObserver(() => {
    if (group.disabled) return;
    unlock.disconnect();
    if (field.isConnected && field.closest('dialog[open]')) field.focus();
  });
  unlock.observe(group, { attributes: true, attributeFilter: ['disabled'] });
}
