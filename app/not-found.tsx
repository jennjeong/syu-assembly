import { Ground } from './ground'
import { Brand } from './mark'
export default function NotFound() {
  return <div className="night"><Ground /><header className="bar still"><Brand /><span /></header>
    <main className="booth one"><section className="paper"><h1>없는 페이지입니다</h1><p>주소를 다시 확인해 주세요. 입장 QR이라면 담당자 화면의 QR을 다시 찍어 주세요.</p><a className="go" href="/">처음으로 가기</a></section></main></div>
}
