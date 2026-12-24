import React from 'react';
import { Link } from 'react-router-dom';
import Footer from '../components/layout/Footer';

/**
 * Public privacy policy (hosted on the app's own domain) — required for the
 * Google OAuth verification. Includes the Google API Services User Data Policy
 * "Limited Use" disclosure for the Calendar scope.
 */
export default function PrivacyPolicyPage() {
    const updated = 'Dezembro de 2026';
    return (
        <div className="min-h-screen flex flex-col bg-white-off">
            <header className="border-b border-grey-light bg-white-pure">
                <div className="max-w-3xl mx-auto px-4 py-4 flex items-center justify-between">
                    <Link to="/" className="inline-flex min-h-11 items-center text-xl font-serif font-bold text-brand-navy">John Styles</Link>
                    <Link to="/" className="inline-flex min-h-11 min-w-11 items-center justify-center text-sm text-brand-navy hover:underline">Início</Link>
                </div>
            </header>

            <main id="main-content" tabIndex={-1} className="flex-1 max-w-3xl mx-auto px-4 py-10">
                <article className="prose dark:prose-invert max-w-none prose-headings:font-serif">
                    <h1>Política de Privacidade — John Styles</h1>
                    <p className="text-grey-medium">Última atualização: {updated}</p>

                    <p>
                        O John Styles é um assistente pessoal de moda que ajuda você a organizar seu
                        guarda-roupa, receber recomendações de estilo e visualizar looks (prova virtual).
                        Esta política explica quais dados coletamos, como os usamos e seus direitos. Ela vale
                        também para a <a href="#loja">loja Fleek Authority</a>.
                    </p>

                    <h2>Dados que coletamos</h2>
                    <ul>
                        <li><strong>Conta</strong>: nome, e-mail e foto do provedor de login (Google/Facebook/Apple).</li>
                        <li><strong>Perfil de estilo</strong>: preferências informadas no onboarding (cores, ocasiões, tipo de corpo, etc.).</li>
                        <li><strong>Guarda-roupa e fotos</strong>: imagens de peças e a foto que você usa na prova virtual.</li>
                        <li><strong>Conversas</strong>: mensagens trocadas com o assistente.</li>
                        <li><strong>Google Agenda (opcional)</strong>: se você conectar, lemos apenas os eventos do dia
                            para sugerir um look adequado. Usamos o escopo somente-leitura
                            (<code>calendar.readonly</code>) e não modificamos sua agenda.</li>
                        <li><strong>Histórico de looks e peças</strong>: registramos os looks sugeridos, provados e
                            salvos, a entrada, a edição e a remoção de peças do guarda-roupa, um retrato mensal das
                            peças do guarda-roupa e mudanças nas suas preferências de estilo, junto de um contexto
                            resumido do dia (data, hora e fuso horário, temperatura, condição do tempo, hemisfério
                            norte ou sul e, se a agenda estiver conectada, se havia eventos no dia e a ocasião e o
                            nível de formalidade estimados). Não guardamos títulos ou detalhes de eventos da agenda,
                            sua localização exata ou cidade, fotos, nem os textos que você escreve para gerar
                            looks.</li>
                    </ul>

                    <h2>Como usamos</h2>
                    <ul>
                        <li>Fornecer as funcionalidades do app (recomendações, prova virtual, análise de peças).</li>
                        <li>Personalizar sugestões com base no seu perfil, guarda-roupa, clima e agenda.</li>
                        <li>Montar seu histórico de looks e gerar insights sobre o seu próprio guarda-roupa (por
                            exemplo, peças pouco usadas, repetição de looks e o que falta ou sobra).</li>
                        <li>Processamento por IA (Google Gemini) para análise de imagens e recomendações.</li>
                    </ul>

                    <h2>Uso Limitado dos dados do Google (Limited Use)</h2>
                    <p>
                        O uso e a transferência, pelo John Styles, de informações recebidas das APIs do Google
                        obedecem à <a className="inline-flex min-h-11 items-center" href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer">Política
                        de Dados do Usuário dos Serviços de API do Google</a>, incluindo os requisitos de Uso Limitado.
                        Os dados da sua Google Agenda são usados exclusivamente para gerar a sugestão de look do dia
                        e, de forma resumida (apenas se havia eventos no dia e a ocasião e o nível de formalidade
                        estimados, nunca títulos ou detalhes dos eventos), para compor o seu histórico de looks e os
                        insights mostrados a você.
                        Eles não são vendidos, não são usados para publicidade e não são compartilhados com terceiros
                        além dos provedores estritamente necessários para operar o recurso.
                    </p>

                    <h2>Compartilhamento com terceiros</h2>
                    <ul>
                        <li><strong>Google Firebase</strong>: autenticação, banco de dados e armazenamento.</li>
                        <li><strong>Google Gemini</strong>: processamento de IA de imagens e texto.</li>
                        <li><strong>n8n</strong>: orquestração do assistente de chat.</li>
                    </ul>
                    <p>Não vendemos seus dados.</p>

                    <h2>Retenção e exclusão</h2>
                    <p>
                        Mantemos seus dados enquanto sua conta existir. Você pode remover peças, fotos e looks a
                        qualquer momento no app. O histórico de looks e peças é mantido enquanto a conta existir e é
                        excluído junto com ela. Para excluir sua conta e dados associados (incluindo a conexão com
                        a Google Agenda), entre em contato pelo e-mail abaixo. Você também pode revogar o acesso à
                        agenda em <a className="inline-flex min-h-11 items-center break-all" href="https://myaccount.google.com/permissions" target="_blank" rel="noopener noreferrer">myaccount.google.com/permissions</a>.
                    </p>

                    <h2>Segurança</h2>
                    <p>
                        Chaves e credenciais sensíveis ficam apenas no servidor; tokens de acesso à agenda são
                        armazenados de forma restrita e não expostos ao navegador.
                    </p>

                    <h2 id="loja">Loja Fleek Authority</h2>
                    <p>
                        Na loja, em fleekauthority.com/loja, você vê preço e estoque, calcula o frete e monta a sacola
                        sem criar conta.
                    </p>
                    <ul>
                        <li><strong>Sacola</strong>: as peças que você escolhe ficam registradas na Nuvemshop, a
                            plataforma da loja. No seu aparelho guardamos só o número e o link da sacola, para ela
                            continuar lá quando você voltar. Para apagar, limpe os dados do site no navegador.</li>
                        <li><strong>CEP</strong>: quando você calcula o frete, o CEP vai para a Nuvemshop com a peça e a
                            quantidade, e volta com prazo e preço. Nós não guardamos o CEP.</li>
                        <li><strong>Altura e peso</strong>: em “Qual meu tamanho?”, a conta é feita no seu aparelho.
                            Esses números não são enviados nem guardados.</li>
                        <li><strong>Compra</strong>: os dados de contato, entrega e pagamento são informados por você no
                            checkout da Nuvemshop. A Fleek recebe os dados do pedido para entregar e atender você.</li>
                        <li><strong>Dados técnicos</strong>: como em qualquer site, seu endereço IP e o tipo de navegador
                            chegam a quem entrega a página: a hospedagem do site, a Nuvemshop (catálogo, sacola, frete
                            e fotos) e o Google (fontes e serviço de login).</li>
                    </ul>
                    <p>A loja não usa cookies de publicidade nem ferramentas de análise de navegação.</p>
                    <p>Dúvidas sobre a loja ou um pedido: <strong>contato@fleekauthority.com</strong>.</p>

                    <h2>Contato</h2>
                    <p>Dúvidas sobre esta política: <strong>paulo.victor.moura@accenture.com</strong>.</p>
                </article>
            </main>

            <Footer />
        </div>
    );
}
