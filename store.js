// 데이터 저장소: Firebase(가족 공유) 또는 localStorage(데모)
const FB = "https://www.gstatic.com/firebasejs/10.12.2";

export async function createStore(config) {
  if (!config.apiKey) return createLocalStore();
  return createFirebaseStore(config);
}

async function createFirebaseStore(config) {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(`${FB}/firebase-app.js`),
    import(`${FB}/firebase-auth.js`),
    import(`${FB}/firebase-firestore.js`),
  ]);
  const app = initializeApp(config);
  const auth = A.getAuth(app);
  let db;
  try {
    db = F.initializeFirestore(app, {
      localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }),
    });
  } catch {
    db = F.getFirestore(app);
  }

  return {
    mode: "firebase",
    onUser(cb) {
      A.getRedirectResult(auth).catch((e) => console.warn(e));
      return A.onAuthStateChanged(auth, (u) =>
        cb(u ? { email: u.email, displayName: u.displayName || "" } : null)
      );
    },
    async signIn() {
      const p = new A.GoogleAuthProvider();
      p.setCustomParameters({ prompt: "select_account" });
      try {
        await A.signInWithPopup(auth, p);
      } catch (e) {
        if (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment") {
          return A.signInWithRedirect(auth, p);
        }
        throw e;
      }
    },
    signOut: () => A.signOut(auth),
    watch(col, cb, onErr) {
      return F.onSnapshot(
        F.collection(db, col),
        (snap) => {
          const m = {};
          snap.forEach((d) => (m[d.id] = d.data()));
          cb(m);
        },
        onErr
      );
    },
    save: (col, id, data) => F.setDoc(F.doc(db, col, id), data),
    remove: (col, id) => F.deleteDoc(F.doc(db, col, id)),
  };
}

function createLocalStore() {
  const KEY = "winter-planner-demo";
  const USER_KEY = "winter-planner-demo-user";
  const load = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
  };
  let data = load();
  const watchers = [];
  const emit = () => watchers.forEach(({ col, cb }) => cb(structuredClone(data[col] || {})));
  const persist = () => { localStorage.setItem(KEY, JSON.stringify(data)); emit(); };
  window.addEventListener("storage", (e) => { if (e.key === KEY) { data = load(); emit(); } });
  let userCb = null;
  const currentUser = () => {
    const n = localStorage.getItem(USER_KEY);
    return n ? { email: `demo-${n}@local`, displayName: n, demoName: n } : null;
  };

  return {
    mode: "local",
    onUser(cb) { userCb = cb; cb(currentUser()); return () => {}; },
    async signIn(name) { localStorage.setItem(USER_KEY, name); userCb?.(currentUser()); },
    async signOut() { localStorage.removeItem(USER_KEY); userCb?.(null); },
    watch(col, cb) {
      const w = { col, cb };
      watchers.push(w);
      setTimeout(() => cb(structuredClone(data[col] || {})), 0);
      return () => watchers.splice(watchers.indexOf(w), 1);
    },
    async save(col, id, value) { (data[col] ||= {})[id] = structuredClone(value); persist(); },
    async remove(col, id) { if (data[col]) delete data[col][id]; persist(); },
  };
}
