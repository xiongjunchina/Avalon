/** Keep the submitted value exact; account passphrases are never silently trimmed. */
export function passphraseDraftError(value:string,confirmation:string):string {
  if(value.length>64)return '口令过长，请适当缩短。';
  if(value.length<8||!/[A-Za-z]/.test(value)||!/[0-9]/.test(value)||/\p{Cc}/u.test(value))return '口令≥8位，须含字母和数字，可使用符号；勿使用换行等控制字符。';
  if(value!==confirmation)return '两次输入的口令不一致，请重新确认。';
  return '';
}
