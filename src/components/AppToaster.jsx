import { Toaster } from 'sonner'

// Mounted once in main.jsx (Root) so toasts also work on the auth screens,
// which render outside the router and Layout.
function AppToaster() {
  return (
    <Toaster
      theme="dark"
      position="bottom-center"
      visibleToasts={3}
      gap={8}
      offset={{ bottom: 24 }}
      mobileOffset={{ bottom: 24, left: 16, right: 16 }}
      style={{
        '--normal-bg': '#111',
        '--normal-text': '#fff',
        '--normal-border': '#111',
        '--border-radius': '14px'
      }}
      toastOptions={{
        style: { fontFamily: "'inter', sans-serif", fontSize: '13px' }
      }}
    />
  )
}

export default AppToaster
