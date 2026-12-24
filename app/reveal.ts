import { useEffect, type RefObject } from 'react'

/** 화면 아래에 있는 [data-rise] 요소를 처음 보일 때 한 번 떠오르게 한다. 스크립트가 없거나 움직임을 줄인 기기에서는 처음부터 보인다. */
export function useReveal(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const io = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) if (isIntersecting) { (target as HTMLElement).dataset.rise = 'done'; io.unobserve(target) }
    })
    for (const el of root.current!.querySelectorAll<HTMLElement>('[data-rise]')) if (el.getBoundingClientRect().top > innerHeight) { el.dataset.rise = 'wait'; io.observe(el) }
    return () => io.disconnect()
  }, [root])
}
