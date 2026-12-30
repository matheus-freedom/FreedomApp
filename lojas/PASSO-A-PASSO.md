# Do código às lojas

O app é o mesmo FreedomApp, empacotado com o Capacitor. As telas vão dentro do app; o servidor e o banco são os de freedom.app.br. Mudou o servidor, vale na hora. **Mudou uma tela, é preciso gerar e enviar uma versão nova.**

## 1. Contas (só o Matheus consegue)
1. **D-U-N-S** da Freedom Language Center Ensino de Idiomas LTDA. Gratuito, até 30 dias.
2. **Google Play Console**, conta de organização. US$ 25, uma vez.
3. **Apple Developer Program**, conta de organização. US$ 99 por ano. Pede e-mail e site no domínio da empresa.

## 2. Firebase (projeto do FreedomApp)
1. Configurações do projeto > Adicionar app > **Android**, pacote `br.app.freedom`. Baixe `google-services.json` para `android/app/`.
2. Adicionar app > **iOS**, pacote `br.app.freedom`. Baixe `GoogleService-Info.plist` para `ios/App/App/`.
3. Cloud Messaging > app iOS > enviar a chave APNs (Apple Developer > Keys).
4. **Chave de API do app.** A chave do site só aceita pedidos vindos de freedom.app.br, e o app não tem esse endereço. No Google Cloud > APIs e serviços > Credenciais, crie outra chave, sem restrição de site, limitada a: Identity Toolkit, Token Service, Cloud Firestore, Cloud Storage for Firebase, Firebase Installations e FCM Registration. Ela vai no segredo `APP_FIREBASE_API_KEY`.

## 3. Segredos no GitHub
Settings > Secrets and variables > Actions.

**Variables** (mesmos valores da Netlify): `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`.

**Secrets:**
| Nome | O que é |
|---|---|
| `APP_FIREBASE_API_KEY` | a chave do passo 2.4 |
| `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_SENHA` | a chave que assina o Android |
| `APPLE_TEAM_ID` | Apple Developer > Membership |
| `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` | App Store Connect > Usuários e acesso > Integrações |

Para criar a chave do Android, no Terminal do Mac:

    keytool -genkeypair -v -keystore freedom.jks -alias freedom -keyalg RSA -keysize 2048 -validity 10000
    base64 -i freedom.jks | pbcopy

A segunda linha copia o texto para colar em `ANDROID_KEYSTORE_BASE64`. **Guarde o arquivo e a senha em dois lugares.** Nunca coloque no GitHub como arquivo.

## 4. Gerar
Aba **Actions** > **App Android** ou **App iPhone** > Run workflow > escreva a versão. O Android entrega um arquivo `.aab` (loja) e um `.apk` (instalar no celular para testar). O iPhone vai sozinho para o TestFlight. Se faltar algo, o processo para no começo e diz o quê.

Antes do primeiro iPhone, crie o app em App Store Connect com o pacote `br.app.freedom`.

## 5. Testar no celular antes de enviar
- [ ] Entrar, sair e entrar de novo; fechar e abrir continua logado
- [ ] Exercício de cada tipo, áudio do listening, chat com o Fred
- [ ] Minhas aulas: apresentação e worksheet abrem e dá para voltar
- [ ] Foto do perfil pela câmera e pela galeria
- [ ] Card do dia: compartilhar
- [ ] Lembrete de aula: ligar e receber
- [ ] Mensagens: enviar, denunciar, bloquear
- [ ] Botão voltar do Android em cada tela
- [ ] Excluir uma conta de teste
- [ ] Sem internet: o app avisa e não trava

## 6. Regras do banco
Publique `firestore.rules` no console **depois** que a versão com `convivio.js` estiver no ar. Antes disso, as mensagens param de ser enviadas.
