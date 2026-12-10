/** Keep the submitted value exact; account passphrases are never silently trimmed. */
export function passphraseDraftError(value:string,confirmation:string):string {
  if(value.length<8||value.length>64||!/[A-Za-z]/.test(value)||!/[0-9]/.test(value)||/\p{Cc}/u.test(value))return '口令需为8–64位，同时包含英文字母和数字，可加入符号；请勿使用换行等控制字符。';
  if(value!==confirmation)return '两次输入的口令不一致，请重新确认。';
  return '';
}
