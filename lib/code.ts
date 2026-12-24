/** 사람이 옮겨 적기 쉬운 글자만 쓴다(I, O, 0, 1 제외). 32자라 바이트를 32로 나눈 나머지가 고르게 나온다. */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
/** 입장 QR에 담는 1회용 코드(50비트)와 휴대전화가 보관하는 투표권(60비트)의 길이. */
export const ENTRY = 10, TICKET = 12

export const random = (length: number) => Array.from(crypto.getRandomValues(new Uint8Array(length)), b => LETTERS[b & 31]).join('')
/** 띄어쓰기, 붙임표, 소문자로 적어도 받는다. 형식이 다르면 빈 문자열. */
export function clean(value: unknown, length: number) {
  const code = typeof value === 'string' ? value.toUpperCase().replace(/[\s-]/g, '') : ''
  return code.length === length && [...code].every(c => LETTERS.includes(c)) ? code : ''
}
export const group = (code: string) => code.replace(/(.{4})(?=.)/g, '$1-')
