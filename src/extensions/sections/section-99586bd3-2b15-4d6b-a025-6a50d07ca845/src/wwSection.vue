<template>
  <main v-if="showLoginUI" class="hushhawk-auth-wrapper hushhawk-gold">
    <div class="signin-layout">
      <section class="signin-visual" aria-label="HushHawk real estate intelligence">
        <div class="signin-brand">
          <img src="/images/brand/hushhawk-mark.png" alt="" width="48" height="48" />
          <span><strong>HushHawk</strong><small>Real estate intelligence</small></span>
        </div>
        <div class="signin-caption">
          <span class="signin-rule" aria-hidden="true"></span>
          <p>Jacksonville, Florida</p>
          <h2>Your real estate<br />command center.</h2>
        </div>
      </section>

      <section class="signin-form-panel" aria-labelledby="signin-title">
        <div class="signin-form-inner">
          <div class="signin-topline">
            <p class="signin-eyebrow">HushHawk workspace</p>
            <HushHawkThemeToggle />
          </div>
          <h1 id="signin-title">Sign in</h1>
          <p class="signin-intro">Access your leads, properties, and deals.</p>

          <form class="signin-form" :aria-busy="isLoading" @submit.prevent="handleLogin">
            <p v-if="errorMessage" class="signin-error" role="alert">{{ errorMessage }}</p>

            <label for="login-email">Email or username</label>
            <input id="login-email" v-model="email" type="text" autocomplete="username"
              autocapitalize="none" spellcheck="false" placeholder="name@company.com"
              required :disabled="isLoading" />

            <label for="login-password">Password</label>
            <div class="signin-password">
              <input id="login-password" v-model="password" :type="showPassword ? 'text' : 'password'"
                autocomplete="current-password" required :disabled="isLoading" />
              <button type="button" :aria-label="showPassword ? 'Hide password' : 'Show password'"
                :disabled="isLoading" @click="showPassword = !showPassword">
                {{ showPassword ? 'Hide' : 'Show' }}
              </button>
            </div>

            <label class="signin-remember">
              <input v-model="rememberMe" type="checkbox" :disabled="isLoading" />
              Remember my email
            </label>

            <button class="btn-auth-gold" type="submit" :disabled="isLoading">
              <span>{{ isLoading ? 'Signing in…' : 'Sign in' }}</span>
              <span v-if="!isLoading" aria-hidden="true">→</span>
            </button>
          </form>

          <p class="signin-help">Need help signing in? Contact your workspace administrator.</p>
        </div>
      </section>
    </div>
  </main>
  <div v-else-if="isAuthRoute || isRedirecting" class="signin-forwarding hushhawk-auth-forwarding hushhawk-gold" role="status">
    <img src="/images/brand/hushhawk-mark.png" alt="" width="48" height="48" />
    <span>Opening your workspace…</span>
  </div>
  <wwLayout v-else path="wwObjects" class="section-base"></wwLayout>
</template>

<script>
import HushHawkThemeToggle from '@/_front/components/HushHawkThemeToggle.vue';
import "@/assets/css/hushhawk-gold.css";
export default {
  name: 'HushHawkLoginPage',
  components: { HushHawkThemeToggle },
  props: {
    content: { type: Object, default: () => ({}) }
  },
  data() {
    return {
      isLoggedIn: false,
      checkingSession: typeof window !== 'undefined' && !!window.localStorage.getItem('hushhawk_auth_token'),
      isRedirecting: false,
      email: '',
      password: '',
      rememberMe: true,
      showPassword: false,
      isLoading: false,
      errorMessage: ''
    };
  },
  computed: {
    isAuthRoute() {
      if (typeof window === 'undefined') return false;
      const path = (this.$route?.path || window.location.pathname || '').toLowerCase();
      return path.includes('/login') || path.includes('/signup') || path.includes('/forgot-password');
    },
    showLoginUI() {
      return !this.isRedirecting && !this.checkingSession && !this.isLoggedIn;
    }
  },
  async mounted() {
    if (typeof window !== 'undefined') {
      // Global logout helper callable anytime
      window.hushhawkLogout = () => {
        const token = window.localStorage.getItem('hushhawk_auth_token');
        if (token) {
          fetch('/api/v1/auth/logout', {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
            keepalive: true
          }).catch(() => {});
        }
        window.__HUSHHAWK_AUTHENTICATED__ = false;
        window.sessionStorage.removeItem('hushhawk_session');
        window.localStorage.removeItem('hushhawk_session');
        window.localStorage.removeItem('ww-auth-session');
        window.localStorage.removeItem('hushhawk_auth_token');
        window.dispatchEvent(new CustomEvent('hushhawk-auth-change', { detail: { authenticated: false } }));
        window.location.href = '/login';
      };

      const token = window.localStorage.getItem('hushhawk_auth_token');
      if (token) {
        try {
          const response = await fetch('/api/auth/get-session', {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
            signal: AbortSignal.timeout(10000)
          });
          if (!response.ok) throw new Error('Could not verify the session.');
          const session = await response.json();
          if (session?.user) {
            window.sessionStorage.setItem('hushhawk_session', JSON.stringify(session.user));
            window.localStorage.setItem('hushhawk_session', JSON.stringify(session.user));
            this.isLoggedIn = true;
          } else {
            window.sessionStorage.removeItem('hushhawk_session');
            window.localStorage.removeItem('hushhawk_session');
            window.localStorage.removeItem('ww-auth-session');
            window.localStorage.removeItem('hushhawk_auth_token');
          }
        } catch {
          this.errorMessage = 'Could not verify your session. Please sign in again.';
        } finally {
          this.checkingSession = false;
        }
      }
      window.__HUSHHAWK_AUTHENTICATED__ = this.isLoggedIn;
      window.dispatchEvent(new CustomEvent('hushhawk-auth-change', { detail: { authenticated: this.isLoggedIn } }));
      if (this.isAuthRoute && this.isLoggedIn) {
        this.isRedirecting = true;
        window.location.replace('/');
      }

      // Restore remembered email if present
      const savedEmail = window.localStorage.getItem('hh_remembered_email');
      if (savedEmail) {
        this.email = savedEmail;
      }
    }
  },
  methods: {
    async handleLogin() {
      this.errorMessage = '';

      let inputEmail = (this.email || '').trim().toLowerCase();
      // Auto-expand username aliases
      if (inputEmail === 'admin') inputEmail = 'admin@hushhawk.com';
      if (inputEmail === 'dejon') inputEmail = 'ellis@elitehomes1.com';
      if (inputEmail === 'darren') inputEmail = 'team@elitehomes1.com';
      if (inputEmail === 'alex') inputEmail = 'alex.richard@elitehomes1.com';
      if (inputEmail === 'waldo') inputEmail = 'waldo.ellis@elitehomes1.com';
      if (inputEmail === 'dispo') inputEmail = 'alex.richard@elitehomes1.com';

      if (!inputEmail) {
        this.errorMessage = 'Enter your email or username.';
        return;
      }

      const inputPass = (this.password || '').trim();
      if (!inputPass) {
        this.errorMessage = 'Enter your password.';
        return;
      }

      this.isLoading = true;

      try {
        // Authenticate directly with live PostgreSQL authentication service
        const authRes = await fetch('/api/v1/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: inputEmail, password: inputPass })
        });

        let authData = null;
        try {
          authData = await authRes.json();
        } catch (e) {
          authData = null;
        }

        if (!authRes.ok || !authData?.ok || !authData.user || !/^[a-f0-9]{64}$/.test(authData.token || '')) {
          this.errorMessage = authData?.error || 'Sign-in is temporarily unavailable. Please try again.';
          return;
        }
        const activeUser = authData.user;
        const token = authData.token;

        const sessionObj = {
          token,
          user: activeUser,
          authenticated: true
        };

        if (typeof window !== 'undefined') {
          if (this.rememberMe) {
            window.localStorage.setItem('hh_remembered_email', this.email);
          } else {
            window.localStorage.removeItem('hh_remembered_email');
          }
          window.sessionStorage.setItem('hushhawk_session', JSON.stringify(activeUser));
          window.localStorage.setItem('hushhawk_session', JSON.stringify(activeUser));
          window.localStorage.setItem('ww-auth-session', JSON.stringify(sessionObj));
          window.localStorage.setItem('hushhawk_auth_token', sessionObj.token);

          this.isLoggedIn = true;
          window.__HUSHHAWK_AUTHENTICATED__ = true;
          window.dispatchEvent(new CustomEvent('hushhawk-auth-change', { detail: { authenticated: true } }));
          this.isRedirecting = true;
          this.isLoading = true;

          // Seamless transition into the Command Center / Admin Panel
          if (this.isAuthRoute) {
            window.location.replace('/');
          } else {
            // If already at '/', reload to cleanly hydrate the admin panel layout
            setTimeout(() => {
              window.location.replace('/');
            }, 100);
          }
        }
      } catch (err) {
        console.warn('[Login Error]', err);
        this.errorMessage = 'Network error communicating with authentication service.';
        this.isLoading = false;
      } finally {
        setTimeout(() => {
          this.isLoading = false;
        }, 1200);
      }
    }
  }
};
</script>

<style scoped>
.section-base { width: 100%; height: 100%; }

.hushhawk-auth-wrapper {
  box-sizing: border-box;
  min-height: 100svh;
  display: grid;
  place-items: center;
  padding: clamp(16px, 5vw, 72px);
  background: radial-gradient(ellipse at 18% 16%, #1b2b42, #0a1423 48%, #070c15 88%);
  color: #fff5e2;
  font-family: "DM Sans", system-ui, sans-serif;
}
.signin-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(340px, 1fr);
  width: min(100%, 1056px);
  min-height: 570px;
  overflow: hidden;
  border: 1px solid #81704e;
  border-radius: 18px;
  box-shadow: 0 28px 80px #0008;
}
.signin-visual {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 36px;
  padding: clamp(24px, 4vw, 52px);
  background:
    linear-gradient(180deg, #080e1abd, #0e17221c 45%, #080e17eb 93%),
    url('/images/hushhawk-skyline-dusk.jpg') 61% center / cover;
}
.signin-brand { display: flex; align-items: center; gap: 12px; }
.signin-brand img {
  flex: none; box-sizing: border-box; width: 64px; height: 64px; padding: 7px; object-fit: contain;
  border: 2px solid transparent; border-radius: 15px;
  background: linear-gradient(160deg, #12294f, #081428) padding-box, linear-gradient(145deg, #ffe9a8, #d9a945 45%, #9a6a1c 70%, #f3cf78) border-box;
  box-shadow: 0 6px 18px rgba(0, 0, 0, .45), 0 0 16px rgba(233, 190, 92, .28);
}
.signin-brand strong { display: block; font: 500 28px/1 Georgia, serif; }
.signin-brand small {
  display: block;
  margin-top: 5px;
  color: #f4d58f;
  font-size: 10px;
  font-weight: 650;
  letter-spacing: .13em;
  text-transform: uppercase;
}
.signin-rule { display: block; width: 42px; height: 1px; background: #eac16a; }
.signin-caption p, .signin-eyebrow {
  color: #eac16a;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: .15em;
  text-transform: uppercase;
}
.signin-caption p { margin: 13px 0 8px; }
.signin-caption h2 {
  margin: 0;
  color: #fff5e2;
  font: 500 clamp(27px, 3.7vw, 50px)/1.05 Georgia, serif;
}
.signin-form-panel {
  display: grid;
  align-items: center;
  padding: clamp(26px, 4vw, 56px);
  border-left: 1px solid #81704e;
  background: var(--hh-panel);
  box-shadow: inset 0 1px #fff2;
}
.signin-form-inner { width: 100%; max-width: 380px; margin: auto; }
.signin-topline { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
.signin-eyebrow { margin: 0; }
.signin-form-inner h1 { margin: 0; color: #fff5e2; font: 500 clamp(36px, 4vw, 54px)/1 Georgia, serif; }
.signin-intro { margin: 12px 0 26px; color: #c4cfdf; font-size: 14px; }
.signin-form { display: grid; gap: 9px; }
.signin-form label { font-size: 13px; font-weight: 650; }
.signin-form > input, .signin-password {
  min-width: 0;
  margin-bottom: 9px;
  border: 1px solid #606b7d;
  border-radius: 8px;
  background: #0a1422;
}
.signin-form > input, .signin-password input {
  box-sizing: border-box;
  width: 100%;
  min-height: 46px;
  padding: 10px 12px;
  color: #fff5e2;
  font: inherit;
  font-size: 16px;
}
.signin-form input::placeholder { color: #9baac0; }
.signin-password { display: flex; align-items: stretch; }
.signin-password input { min-width: 0; border: none; border-radius: 8px; background: transparent; }
.signin-password button {
  background: transparent; border: 0; padding: 0 12px;
  color: #f4d58f; font: inherit; font-size: 12px; cursor: pointer;
}
.signin-form .signin-remember {
  display: flex; align-items: center; gap: 7px; margin: 0 0 8px; color: #c4cfdf; font-weight: 500;
}
.signin-remember input { width: 16px; height: 16px; margin: 0; accent-color: #eac16a; }
.signin-form .btn-auth-gold {
  display: flex; align-items: center; justify-content: space-between; min-height: 46px;
  border: 1px solid #edc57d; border-radius: 8px; padding: 9px 14px;
  background: var(--hh-gold-button); color: #241807; font: inherit; font-weight: 750;
  box-shadow: inset 0 1px #fff0aa80, 0 5px 14px #0004; cursor: pointer;
}
.signin-form .btn-auth-gold:hover:not(:disabled) { filter: brightness(1.09); }
.signin-form :is(input, button):disabled { opacity: .68; cursor: wait; }
.signin-error { margin: 0; color: #ffd2c7; font-size: 13px; }
.signin-help { margin: 22px 0 0; padding-top: 15px; border-top: 1px solid #596173; color: #b9c5d7; font-size: 12px; }
.signin-forwarding {
  min-height: 100svh; display: flex; align-items: center; justify-content: center; gap: 12px;
  background: #080e17; color: #fff5e2; font: 500 14px system-ui, sans-serif;
}
@media (max-width: 720px) {
  .signin-layout { grid-template-columns: minmax(0, 1fr); min-height: auto; max-width: 440px; }
  .signin-visual { min-height: 110px; padding: 19px 22px; background-position: center 63%; }
  .signin-caption { display: none; }
  .signin-form-panel { padding: 24px 22px; border-left: 0; border-top: 1px solid #81704e; }
}
/* The image keeps its own contrast treatment in both themes. */
.signin-visual { color: #fff5e2; }
@media (max-width: 560px) {
  .signin-brand img { width: 54px; height: 54px; padding: 5px; border-radius: 13px; }
  .signin-brand small { white-space: nowrap; letter-spacing: .08em; }
}
</style>
