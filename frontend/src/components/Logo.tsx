// 폭싹 로고(피그마 원본: 집·새싹 그림과 글자)
export function LogoMark({ size = 26 }: { size?: number }) {
  return <img src="/design/mark.svg" alt="" width={size} height={Math.round(size * 21 / 26)} style={{ width: size, height: size * 21 / 26 }} />; // eslint-disable-line @next/next/no-img-element
}

export function Wordmark({ height = 20 }: { height?: number }) {
  return <img src="/design/wordmark.svg" alt="폭싹" width={Math.round(height * 41 / 19.5)} height={height} style={{ width: height * 41 / 19.5, height }} />; // eslint-disable-line @next/next/no-img-element
}
