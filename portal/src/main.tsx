import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

const poolId = import.meta.env.VITE_COGNITO_USER_POOL_ID as string | undefined
const clientId = import.meta.env.VITE_COGNITO_CLIENT_ID as string | undefined
const raiz = createRoot(document.getElementById('root')!)

async function iniciar() {
  if (!poolId || !clientId) {
    // Sin Cognito configurado: modo demo sin inicio de sesión.
    raiz.render(<StrictMode><App /></StrictMode>)
    return
  }
  // Inicio de sesión con Amazon Cognito (se carga solo si está configurado).
  const [{ Amplify }, { I18n }, ui] = await Promise.all([
    import('aws-amplify'),
    import('aws-amplify/utils'),
    import('@aws-amplify/ui-react'),
    import('@aws-amplify/ui-react/styles.css'),
  ])
  Amplify.configure({ Auth: { Cognito: { userPoolId: poolId, userPoolClientId: clientId } } })
  I18n.putVocabularies(ui.translations)
  I18n.setLanguage('es')
  const { Authenticator } = ui
  raiz.render(
    <StrictMode>
      <Authenticator hideSignUp={import.meta.env.VITE_COGNITO_SIGNUP !== 'true'}
        components={{ Header: () => <h1 style={{ textAlign: 'center', margin: '32px 0 16px' }}>PreB</h1> }}>
        {({ signOut, user }) => <App usuario={user?.signInDetails?.loginId} salir={signOut} />}
      </Authenticator>
    </StrictMode>,
  )
}

void iniciar()
