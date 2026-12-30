import { reportNonFatal } from "@/lib/errors";
import Support, { AdminSupport } from "@/pages/Support";
import { Routes, Route, Navigate, useParams } from 'react-router'
import { lazy, Suspense, useEffect } from 'react'
import { Loader2 } from 'lucide-react'
import SessionGuard from '@/components/SessionGuard'
import { PWAInstallBanner } from '@/components/PWAInstallBanner'
import { DynamicManifest } from '@/components/DynamicManifest'
import { trpcMutate } from '@/hooks/useDeliveryData'
import { getRoleUser } from '@/hooks/useSessionSync'

// Core customer pages (Carga inmediata para navegación instantánea sin pantallas de carga)
import CustomerHome from './pages/customer/Home'
import CustomerSearch from './pages/customer/Search'
import Cart from './pages/customer/Cart'
import CustomerProfile from './pages/customer/Profile'

// Public & secondary customer pages (lazy)
const PartnerApply = lazy(() => import('./pages/partners/Apply'))
const AdminPartnerApplications = lazy(() => import('./pages/admin/PartnerApplications'))
const Welcome = lazy(() => import('./pages/customer/Welcome'))
const Register = lazy(() => import('./pages/customer/Register'))
const CustomerLogin = lazy(() => import('./pages/customer/CustomerLogin'))
const CommerceDetail = lazy(() => import('./pages/customer/CommerceDetail'))
const OrderTracking = lazy(() => import('./pages/customer/OrderTracking'))
const Chat = lazy(() => import('./pages/customer/Chat'))
const DownloadApp = lazy(() => import('./pages/customer/DownloadApp'))
const DownloadPartners = lazy(() => import('./pages/driver/DownloadPartners'))

// Driver app
const DriverHome = lazy(() => import('./pages/driver/DriverHome'))
const DriverOrder = lazy(() => import('./pages/driver/DriverOrder'))
const DriverEarnings = lazy(() => import('./pages/driver/DriverEarnings'))
const DriverWallet = lazy(() => import('./pages/driver/DriverWallet'))
const DriverProfile = lazy(() => import('./pages/driver/DriverProfile'))
const DriverChat = lazy(() => import('./pages/driver/DriverChat'))
const DriverHistory = lazy(() => import('./pages/driver/DriverHistory'))

// Commerce dashboard
const CommerceDashboard = lazy(() => import('./pages/commerce/Dashboard'))
const CommerceOrders = lazy(() => import('./pages/commerce/Orders'))
const CommerceProducts = lazy(() => import('./pages/commerce/Products'))
const CommerceStats = lazy(() => import('./pages/commerce/Stats'))
const CommerceProfile = lazy(() => import('./pages/commerce/Profile'))

// Admin dashboard
const AdminDashboard = lazy(() => import('./pages/admin/Dashboard'))
const AdminCommerces = lazy(() => import('./pages/admin/Commerces'))
const AdminDrivers = lazy(() => import('./pages/admin/Drivers'))
const AdminOrders = lazy(() => import('./pages/admin/Orders'))
const AdminProducts = lazy(() => import('./pages/admin/Products'))
const AdminWhatsApp = lazy(() => import("./pages/admin/WhatsApp"));
const AdminSettings = lazy(() => import('./pages/admin/Settings'))
const AdminServiceZones = lazy(() => import('./pages/admin/ServiceZones'))
const AdminWallet = lazy(() => import('./pages/admin/Wallet'))
const AdminCampaigns = lazy(() => import('./pages/admin/DeliveryCampaigns'))
const AdminLegalRequests = lazy(() => import('./pages/admin/LegalRequests'))

// Auth & Legal
const Login = lazy(() => import('./pages/Login'))
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy'))
const TermsAndConditions = lazy(() => import('./pages/legal/TermsAndConditions'))
const RefundPolicy = lazy(() => import('./pages/legal/RefundPolicy'))
const RegretButton = lazy(() => import('./pages/legal/RegretButton'))
const ConsumerProtection = lazy(() => import('./pages/legal/ConsumerProtection'))
const DeleteAccount = lazy(() => import('./pages/legal/DeleteAccount'))
const LegalHub = lazy(() => import('./pages/legal/LegalHub'))
const NotFound = lazy(() => import('./pages/NotFound'))



function LegacyCommerceRedirect() {
  const { id } = useParams<{ id: string }>()
  if (id && /^\d+$/.test(id)) {
    return <Navigate to={`/store/${id}`} replace />
  }
  return <NotFound />
}

function LoadingFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F7F7FA] dark:bg-[#0A0A0D]">
      <Loader2 className="h-8 w-8 animate-spin text-brand" />
    </div>
  )
}

function SessionRefresh() {
  useEffect(() => {
    const interval = setInterval(async () => {
      // El cliente tiene su propio refresh deslizante en useCustomerSession.
      // Solo refrescamos si hay una sesión profesional realmente cacheada.
      const hasProfessionalSession =
        Boolean(getRoleUser("merchant")) ||
        Boolean(getRoleUser("driver")) ||
        Boolean(getRoleUser("admin"))
      if (!hasProfessionalSession) return
      try {
        await trpcMutate("login.refresh", {})
      } catch (error) { reportNonFatal("professional session refresh", error); }
    }, 9 * 60 * 1000) // each 9 minutes
    return () => clearInterval(interval)
  }, [])
  return null
}

import { useLocation } from 'react-router'
import { AnimatePresence, MotionConfig } from 'framer-motion'
import { PageTransition } from '@/components/PageTransition'

function AnimatedRoutes() {
  const location = useLocation()
  
  return (
    <AnimatePresence initial={false}>
      <Routes location={location} key={location.pathname}>
        {/* Customer App Routes */}
        <Route path="/" element={<PageTransition><Welcome /></PageTransition>} />
        <Route path="/register" element={<PageTransition><Register /></PageTransition>} />
        <Route path="/socios" element={<PageTransition><PartnerApply /></PageTransition>} />
        <Route path="/customer-login" element={<PageTransition><CustomerLogin /></PageTransition>} />
        <Route path="/descargar" element={<PageTransition><DownloadApp /></PageTransition>} />
        <Route path="/descargar-socios" element={<PageTransition><DownloadPartners /></PageTransition>} />
        <Route path="/home" element={<SessionGuard role="customer"><PageTransition><CustomerHome /></PageTransition></SessionGuard>} />
        <Route path="/search" element={<SessionGuard role="customer"><PageTransition><CustomerSearch /></PageTransition></SessionGuard>} />
        <Route path="/store/:id" element={<SessionGuard role="customer"><PageTransition><CommerceDetail /></PageTransition></SessionGuard>} />
        <Route path="/commerce/:id" element={<LegacyCommerceRedirect />} />
        <Route path="/cart" element={<SessionGuard role="customer"><PageTransition><Cart /></PageTransition></SessionGuard>} />
        <Route path="/order/:id" element={<SessionGuard role="customer"><PageTransition><OrderTracking /></PageTransition></SessionGuard>} />
        <Route path="/chat/:orderId" element={<SessionGuard role="customer"><PageTransition><Chat /></PageTransition></SessionGuard>} />
        <Route path="/profile" element={<SessionGuard role="customer"><PageTransition><CustomerProfile /></PageTransition></SessionGuard>} />

        <Route path="/profile/soporte" element={<SessionGuard role="customer"><Support role="customer" /></SessionGuard>} />
        <Route path="/driver/profile/soporte" element={<SessionGuard role="driver"><Support role="driver" /></SessionGuard>} />
        <Route path="/commerce/profile/soporte" element={<SessionGuard role="merchant"><Support role="merchant" /></SessionGuard>} />
        <Route path="/admin/soporte" element={<SessionGuard role="admin"><AdminSupport /></SessionGuard>} />

        {/* Driver App Routes */}
        <Route path="/driver" element={<SessionGuard role="driver"><DriverHome /></SessionGuard>} />
        <Route path="/driver/order" element={<Navigate to="/driver" replace />} />
        <Route path="/driver/order/:id" element={<SessionGuard role="driver"><DriverOrder /></SessionGuard>} />
        <Route path="/driver/earnings" element={<SessionGuard role="driver"><DriverEarnings /></SessionGuard>} />
        <Route path="/driver/wallet" element={<SessionGuard role="driver"><DriverWallet /></SessionGuard>} />
        <Route path="/driver/profile" element={<SessionGuard role="driver"><DriverProfile /></SessionGuard>} />
        <Route path="/driver/chat/:orderId" element={<SessionGuard role="driver"><DriverChat /></SessionGuard>} />
        <Route path="/driver/history" element={<SessionGuard role="driver"><DriverHistory /></SessionGuard>} />

        {/* Commerce Dashboard Routes */}
        <Route path="/commerce" element={<SessionGuard role="merchant"><CommerceDashboard /></SessionGuard>} />
        <Route path="/commerce/orders" element={<SessionGuard role="merchant"><CommerceOrders /></SessionGuard>} />
        <Route path="/commerce/products" element={<SessionGuard role="merchant"><CommerceProducts /></SessionGuard>} />
        <Route path="/commerce/stats" element={<SessionGuard role="merchant"><CommerceStats /></SessionGuard>} />
        <Route path="/commerce/profile" element={<SessionGuard role="merchant"><CommerceProfile /></SessionGuard>} />

        {/* Admin Dashboard Routes */}
        <Route path="/admin" element={<SessionGuard role="admin"><AdminDashboard /></SessionGuard>} />
        <Route path="/admin/commerces" element={<SessionGuard role="admin"><AdminCommerces /></SessionGuard>} />
        <Route path="/admin/drivers" element={<SessionGuard role="admin"><AdminDrivers /></SessionGuard>} />
        <Route path="/admin/orders" element={<SessionGuard role="admin"><AdminOrders /></SessionGuard>} />
        <Route path="/admin/products" element={<SessionGuard role="admin"><AdminProducts /></SessionGuard>} />
        <Route path="/admin/solicitudes" element={<SessionGuard role="admin"><AdminPartnerApplications /></SessionGuard>} />
        <Route path="/admin/whatsapp" element={<SessionGuard role="admin"><AdminWhatsApp /></SessionGuard>} />
        <Route path="/admin/settings" element={<SessionGuard role="admin"><AdminSettings /></SessionGuard>} />
        <Route path="/admin/wallet" element={<SessionGuard role="admin"><AdminWallet /></SessionGuard>} />
        <Route path="/admin/campanas" element={<SessionGuard role="admin"><AdminCampaigns /></SessionGuard>} />
        <Route path="/admin/legal" element={<SessionGuard role="admin"><AdminLegalRequests /></SessionGuard>} />
        <Route path="/admin/service-zones" element={<SessionGuard role="admin"><AdminServiceZones /></SessionGuard>} />

        {/* Auth & Legal */}
        <Route path="/login" element={<PageTransition><Login /></PageTransition>} />
        <Route path="/legal" element={<PageTransition><LegalHub /></PageTransition>} />
        <Route path="/terminos-y-condiciones" element={<PageTransition><TermsAndConditions /></PageTransition>} />
        <Route path="/terminos" element={<PageTransition><TermsAndConditions /></PageTransition>} />
        <Route path="/politica-de-privacidad" element={<PageTransition><PrivacyPolicy /></PageTransition>} />
        <Route path="/privacidad" element={<PageTransition><PrivacyPolicy /></PageTransition>} />
        <Route path="/politica-de-reembolso" element={<PageTransition><RefundPolicy /></PageTransition>} />
        <Route path="/reembolsos" element={<PageTransition><RefundPolicy /></PageTransition>} />
        <Route path="/boton-de-arrepentimiento" element={<PageTransition><RegretButton /></PageTransition>} />
        <Route path="/arrepentimiento" element={<PageTransition><RegretButton /></PageTransition>} />
        <Route path="/defensa-del-consumidor" element={<PageTransition><ConsumerProtection /></PageTransition>} />
        <Route path="/eliminar-cuenta" element={<PageTransition><DeleteAccount /></PageTransition>} />
        <Route path="*" element={<PageTransition><NotFound /></PageTransition>} />
      </Routes>
    </AnimatePresence>
  )
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <Suspense fallback={<LoadingFallback />}>
        <DynamicManifest />
        <SessionRefresh />
        <AnimatedRoutes />
        <PWAInstallBanner />
      </Suspense>
    </MotionConfig>
  )
}
