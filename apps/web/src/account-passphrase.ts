/** Keep the submitted value exact; account passphrases are never silently trimmed. */
export function passphraseDraftError(value:string,confirmation:string):string {
  if(!/^[A-Za-z0-9]{8,64}$/.test(value))return '口令需为8–64位字母或数字，无需强制混合。';
  if(value!==confirmation)return '两次输入的口令不一致，请重新确认。';
  return '';
}
