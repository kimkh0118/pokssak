// 화면 전환 효과는 쓰지 않는다: 움직이는 동안 고정(fixed) 화면·하단 버튼 위치가 깨진다. 목록·카드 쪽 효과만 사용
export default function Template({ children }: { children: React.ReactNode }) {
  return children;
}
