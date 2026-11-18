import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { ThemeSwitch } from '../components/ThemeSwitch'

const CONTROLLER = 'Camila Félix dos Reis'
const CONTACT = 'camilafelixdosreis@gmail.com'
const UPDATED = '11 de novembro de 2026'

/** Public privacy policy and terms of use, reachable without signing in. */
export function Legal() {
  const terms = useLocation().pathname === '/termos'
  return (
    <main className="entry-page legal-page">
      <ThemeSwitch className="entry-theme" />
      <article className="legal-content">
        <Link to="/" className="legal-brand">
          <img src="/figma/logo.svg" width="36" height="36" alt="" />
          Quitanda
        </Link>
        <nav className="legal-tabs" aria-label="Documentos">
          <Link to="/privacidade" aria-current={terms ? undefined : 'page'}>
            Política de privacidade
          </Link>
          <Link to="/termos" aria-current={terms ? 'page' : undefined}>
            Termos de uso
          </Link>
        </nav>
        {terms ? <Terms /> : <Privacy />}
        <p className="legal-updated">Última atualização: {UPDATED}.</p>
      </article>
    </main>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  )
}

const Mail = () => <a href={`mailto:${CONTACT}`}>{CONTACT}</a>

function Privacy() {
  return (
    <>
      <h1>Política de privacidade</h1>
      <p className="legal-lead">
        A Quitanda organiza o seu dinheiro. Para isso, guarda dados financeiros que você registra,
        importa ou autoriza buscar no seu banco. Esta política explica quais dados são esses, para
        que servem, com quem são compartilhados e como você controla tudo, conforme a Lei Geral de
        Proteção de Dados (Lei nº 13.709/2018).
      </p>

      <Section title="1. Quem cuida dos seus dados">
        <p>
          A Quitanda é um projeto mantido por {CONTROLLER}, que é a controladora dos dados pessoais
          tratados no serviço. Para qualquer pedido sobre os seus dados, escreva para <Mail />.
        </p>
      </Section>

      <Section title="2. Quais dados guardamos">
        <ul>
          <li>
            <strong>Cadastro:</strong> nome, e-mail e senha. A senha é guardada apenas em forma
            cifrada (hash), nunca em texto. Se você usar biometria (passkey), guardamos só a chave
            pública do seu aparelho.
          </li>
          <li>
            <strong>Dados financeiros que você informa:</strong> lançamentos, contas a pagar,
            cartões, limites, desejos, orçamento, renda prevista, o histórico da Conversar e as
            palavras que você usa nas perguntas, para ela entender o seu jeito de perguntar.
          </li>
          <li>
            <strong>Dados do Open Finance,</strong> quando você conecta um banco: contas, saldos,
            transações, faturas e parcelas, além da data e da validade do seu consentimento.
          </li>
          <li>
            <strong>Dados técnicos de segurança:</strong> sessão de acesso, contagem de tentativas
            de login (com identificadores cifrados) e um registro de cada acesso aos seus dados
            bancários, que não pode ser alterado.
          </li>
        </ul>
        <p>
          Não pedimos CPF, documentos nem senhas de banco. A conexão bancária é feita no ambiente do
          agregador autorizado, sem que a Quitanda veja as suas credenciais.
        </p>
      </Section>

      <Section title="3. Extratos em OFX, PDF e CSV">
        <p>
          O arquivo que você importa é lido no seu próprio navegador. Só os lançamentos que você
          confirmar são enviados ao servidor. O arquivo em si não é enviado nem guardado.
        </p>
      </Section>

      <Section title="4. Para que usamos e com qual base legal">
        <ul>
          <li>
            Prestar o serviço que você pediu: calcular saldo, gasto por dia, plano de quitação,
            projeção e desejos (execução de contrato, art. 7º, V).
          </li>
          <li>
            Buscar dados no seu banco pelo Open Finance, somente com o seu consentimento, que você
            pode revogar a qualquer momento (consentimento, art. 7º, I).
          </li>
          <li>
            Proteger a sua conta e prevenir fraudes, como limitar tentativas de acesso e registrar
            acessos aos dados bancários (legítimo interesse e segurança, art. 7º, IX).
          </li>
          <li>Enviar e-mails de confirmação de endereço e de troca de senha.</li>
        </ul>
        <p>
          Não usamos os seus dados para publicidade, não vendemos dados e não usamos ferramentas de
          rastreamento ou análise de terceiros. As respostas da Conversar são calculadas a partir
          dos seus registros, sem inteligência artificial externa. O vocabulário que ela aprende é
          só seu e é apagado junto com a conta.
        </p>
      </Section>

      <Section title="5. Com quem compartilhamos">
        <ul>
          <li>
            <strong>Pluggy</strong>, agregador de Open Finance: recebe um identificador interno da
            sua conta e entrega à Quitanda os dados das instituições que você autorizar.
          </li>
          <li>
            <strong>Resend</strong>, serviço de envio de e-mail: recebe o seu nome, o seu e-mail e o
            link de confirmação ou de troca de senha.
          </li>
          <li>
            <strong>Provedor de hospedagem</strong> do servidor onde os dados ficam guardados.
          </li>
          <li>
            <strong>Pessoas da sua Nossa banca:</strong> veem os registros compartilhados da banca.
            Só veem a sua Minha banca se você ativar o compartilhamento, e nunca veem os itens que
            você marcar para esconder.
          </li>
          <li>Autoridades, quando houver obrigação legal ou ordem judicial.</li>
        </ul>
        <p>
          Alguns desses fornecedores, como o serviço de e-mail, ficam fora do Brasil. Nesses casos,
          a transferência ocorre para cumprir o serviço que você contratou e com fornecedores que
          adotam medidas de proteção compatíveis com a LGPD (art. 33).
        </p>
      </Section>

      <Section title="6. Por quanto tempo guardamos">
        <ul>
          <li>Os dados ficam guardados enquanto a sua conta existir.</li>
          <li>
            A sessão termina após 12 horas sem uso e dura no máximo 7 dias. Os links de e-mail valem
            48 horas (confirmação) ou 30 minutos (troca de senha).
          </li>
          <li>
            Quando o consentimento do Open Finance vence, os dados trazidos daquela conexão são
            apagados automaticamente. Você pode desligar essa opção em Ajustes. Ao desconectar um
            banco, os dados trazidos dele são apagados, a menos que você escolha mantê-los. Dados
            mantidos podem ser apagados em Ajustes.
          </li>
          <li>
            Ao excluir a conta, apagamos os seus dados do banco de dados. Cópias de segurança são
            mantidas por até 14 dias e depois descartadas.
          </li>
          <li>
            O registro de acessos aos dados bancários é mantido mesmo após a exclusão, para
            comprovar os consentimentos dados e o cumprimento da lei.
          </li>
        </ul>
      </Section>

      <Section title="7. Como protegemos">
        <p>
          Acesso só por HTTPS, senhas cifradas com algoritmo resistente a ataques, login por
          biometria, códigos de sessão e de convite guardados apenas em forma cifrada, limites de
          tentativas e cookies protegidos contra acesso por scripts. Nenhum sistema é totalmente
          imune a falhas. Se acontecer um incidente que possa trazer risco a você, avisaremos você e
          a Autoridade Nacional de Proteção de Dados (ANPD).
        </p>
      </Section>

      <Section title="8. Seus direitos">
        <p>Você pode, a qualquer momento:</p>
        <ul>
          <li>confirmar se tratamos os seus dados e acessá-los;</li>
          <li>corrigir dados incompletos ou errados, direto no app;</li>
          <li>exportar os dados da banca e do mês em Ajustes;</li>
          <li>excluir a sua conta e os seus dados em Ajustes;</li>
          <li>revogar o consentimento do Open Finance, desconectando o banco;</li>
          <li>saber com quem os seus dados foram compartilhados;</li>
          <li>pedir a portabilidade ou se opor a um tratamento.</li>
        </ul>
        <p>
          Para o que não estiver disponível no app, escreva para <Mail />. Respondemos em até 15
          dias. Você também pode reclamar à ANPD.
        </p>
      </Section>

      <Section title="9. Cookies">
        <p>
          Usamos um único cookie, necessário para manter você conectado. Não usamos cookies de
          publicidade nem de rastreamento.
        </p>
      </Section>

      <Section title="10. Idade">
        <p>A Quitanda é destinada a pessoas com 18 anos ou mais.</p>
      </Section>

      <Section title="11. Mudanças nesta política">
        <p>
          Se esta política mudar de forma relevante, avisaremos no app ou por e-mail antes de a
          mudança valer.
        </p>
      </Section>
    </>
  )
}

function Terms() {
  return (
    <>
      <h1>Termos de uso</h1>
      <p className="legal-lead">
        Estes termos valem para quem usa a Quitanda. Ao criar uma conta, você concorda com eles e
        com a <Link to="/privacidade">Política de privacidade</Link>.
      </p>

      <Section title="1. O que é a Quitanda">
        <p>
          A Quitanda é uma ferramenta de organização financeira pessoal, mantida por {CONTROLLER}.
          Ela não é banco nem instituição financeira, não movimenta dinheiro, não faz pagamentos e
          não oferece consultoria ou recomendação de investimento.
        </p>
        <p>
          Saldo previsto, gasto por dia, projeção, plano de quitação e veredito de desejos são
          estimativas calculadas com os dados disponíveis. Confira valores, taxas e vencimentos com
          o seu banco antes de decidir.
        </p>
      </Section>

      <Section title="2. Sua conta">
        <ul>
          <li>Você precisa ter 18 anos ou mais e informar dados verdadeiros.</li>
          <li>A conta é pessoal. Guarde a sua senha e os aparelhos com biometria cadastrada.</li>
          <li>Você é responsável pelo que for feito na sua conta.</li>
        </ul>
      </Section>

      <Section title="3. Planos e preços">
        <p>
          O uso com lançamentos manuais e importação de extratos em OFX, PDF e CSV é gratuito. A
          conexão automática com bancos pelo Open Finance poderá ser oferecida por assinatura. Preço
          e condições serão informados antes de qualquer cobrança, e nada será cobrado sem a sua
          contratação.
        </p>
      </Section>

      <Section title="4. Open Finance">
        <p>
          A conexão bancária depende do seu consentimento, do agregador autorizado e da
          disponibilidade de cada instituição. O acesso é somente de leitura. Você pode revogar o
          consentimento a qualquer momento, no app ou no seu banco.
        </p>
      </Section>

      <Section title="5. Nossa banca">
        <p>
          Quem participa de uma Nossa banca vê os registros compartilhados dela. Compartilhar a sua
          Minha banca é uma escolha sua, que pode ser desfeita a qualquer momento. Só convide
          pessoas em quem você confia e só registre dados de outras pessoas com a autorização delas.
        </p>
      </Section>

      <Section title="6. O que não é permitido">
        <ul>
          <li>usar dados de terceiros sem autorização;</li>
          <li>tentar acessar contas, dados ou partes do sistema que não são suas;</li>
          <li>copiar, fazer engenharia reversa ou revender o software;</li>
          <li>sobrecarregar o serviço com acessos automatizados.</li>
        </ul>
      </Section>

      <Section title="7. Propriedade">
        <p>
          O software, o nome e a identidade visual da Quitanda pertencem a {CONTROLLER}. Os seus
          dados pertencem a você.
        </p>
      </Section>

      <Section title="8. Disponibilidade e responsabilidade">
        <p>
          A Quitanda está em fase piloto e pode passar por mudanças, instabilidades e interrupções.
          Fazemos o possível para manter o serviço correto e no ar, mas não garantimos funcionamento
          sem falhas. As decisões financeiras são suas. Nada nestes termos limita direitos que o
          Código de Defesa do Consumidor garante a você.
        </p>
      </Section>

      <Section title="9. Encerramento">
        <p>
          Você pode excluir a sua conta a qualquer momento, em Ajustes. Contas que violarem estes
          termos podem ser suspensas, com aviso sempre que possível.
        </p>
      </Section>

      <Section title="10. Mudanças e lei aplicável">
        <p>
          Avisaremos mudanças relevantes antes de valerem. Estes termos seguem a lei brasileira, e
          eventuais disputas podem ser levadas ao foro do seu domicílio.
        </p>
      </Section>

      <Section title="11. Contato">
        <p>
          Dúvidas, sugestões ou pedidos: <Mail />.
        </p>
      </Section>
    </>
  )
}
