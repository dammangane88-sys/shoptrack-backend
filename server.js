// ══════════════════════════════════════════════════════════════
//  SHOPTRACK PRO — BACKEND v6
//  Multi-rôles | Import CSV/XLSX | Transferts | Inventaire
//  Rapports | Notifications automatiques
// ══════════════════════════════════════════════════════════════

const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const low = require("lowdb");
const FileSync = require("lowdb/adapters/FileSync");
const { v4: uuidv4 } = require("uuid");

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || "shoptrack-royale-secret-2024";
const DATA_DIR = path.join(__dirname, "data");
const UPLOAD_DIR = path.join(__dirname, "uploads");

// Créer les dossiers nécessaires
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ── BASE DE DONNÉES ──────────────────────────────────────────
const adapter = new FileSync(path.join(DATA_DIR, "db.json"));
const db = low(adapter);

db.defaults({
  users: [],
  boutiques: [],
  employes: [],
  produits: [],
  ventes: [],
  lignes_vente: [],
  transferts: [],
  inventaires: [],
  notifications: [],
  trafic: [],
  counters: { vente: 1000 },
}).write();

// ── MIDDLEWARES ──────────────────────────────────────────────
app.use(cors());
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));
app.use("/uploads", express.static(UPLOAD_DIR));

const upload = multer({ dest: UPLOAD_DIR, limits: { fileSize: 5 * 1024 * 1024 } });

// Auth middleware
const auth = (req, res, next) => {
  const h = req.headers.authorization;
  if (!h || !h.startsWith("Bearer ")) return res.status(401).json({ success: false, message: "Token manquant" });
  try {
    const decoded = jwt.verify(h.split(" ")[1], JWT_SECRET);
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ success: false, message: "Token invalide" });
  }
};

const adminOnly = (req, res, next) => {
  if (req.user.role !== "admin") return res.status(403).json({ success: false, message: "Accès réservé aux administrateurs" });
  next();
};

// ── INIT DONNÉES DEMO ────────────────────────────────────────
async function initDemoData() {
  const users = db.get("users").value();
  if (users.length === 0) {
    const pwHash = await bcrypt.hash("Admin1234", 10);
    db.get("users").push({
      id: 1,
      nom: "Admin Royale",
      email: "admin@shoptrack.ci",
      password: pwHash,
      role: "admin",
      boutique_id: null,
      created_at: new Date().toISOString(),
    }).write();

    // Boutiques
    db.get("boutiques").push(
      { id: 1, nom: "Boutique Cocody", adresse: "Cocody Riviera", ville: "Abidjan", telephone: "+225 07 00 00 00", ca_mois: 0, created_at: new Date().toISOString() },
      { id: 2, nom: "Boutique Plateau", adresse: "Rue du Commerce", ville: "Abidjan", telephone: "+225 07 11 11 11", ca_mois: 0, created_at: new Date().toISOString() }
    ).write();

    // Produits
    const produits = [
      { id: 1, nom: "Crème hydratante Royale", code_barre: "RSC001", categorie: "Soins visage", prix_achat: 3500, prix_vente: 7500, stock_actuel: 45, stock_min: 10, boutique_id: 1 },
      { id: 2, nom: "Parfum Élégance Gold", code_barre: "RSC002", categorie: "Parfumerie", prix_achat: 15000, prix_vente: 28000, stock_actuel: 20, stock_min: 5, boutique_id: 1 },
      { id: 3, nom: "Rouge à lèvres Nude", code_barre: "RSC003", categorie: "Maquillage", prix_achat: 1800, prix_vente: 3500, stock_actuel: 8, stock_min: 10, boutique_id: 1 },
      { id: 4, nom: "Fond de teint naturel", code_barre: "RSC004", categorie: "Maquillage", prix_achat: 5000, prix_vente: 9500, stock_actuel: 30, stock_min: 8, boutique_id: 2 },
      { id: 5, nom: "Huile de coco bio", code_barre: "RSC005", categorie: "Soins corps", prix_achat: 2500, prix_vente: 5000, stock_actuel: 3, stock_min: 10, boutique_id: 2 },
      { id: 6, nom: "Mascara Volume Max", code_barre: "RSC006", categorie: "Maquillage", prix_achat: 2200, prix_vente: 4500, stock_actuel: 25, stock_min: 5, boutique_id: 1 },
    ];
    produits.forEach(p => db.get("produits").push({ ...p, created_at: new Date().toISOString() }).write());

    // Notifications demo
    db.get("notifications").push(
      { id: 1, type: "alerte_stock", message: "Stock faible : Rouge à lèvres Nude (8 unités)", boutique_id: 1, boutique_nom: "Boutique Cocody", lue: false, created_at: new Date().toISOString() },
      { id: 2, type: "alerte_stock", message: "Stock critique : Huile de coco bio (3 unités)", boutique_id: 2, boutique_nom: "Boutique Plateau", lue: false, created_at: new Date().toISOString() }
    ).write();

    // Ventes démo
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const date = new Date(now);
      date.setDate(date.getDate() - i);
      const nbVentes = 2 + Math.floor(Math.random() * 5);
      for (let j = 0; j < nbVentes; j++) {
        const prod = produits[Math.floor(Math.random() * 3)];
        const qty = 1 + Math.floor(Math.random() * 3);
        const total = prod.prix_vente * qty;
        const venteId = db.get("ventes").value().length + 1;
        const counter = db.get("counters.vente").value() + 1;
        db.set("counters.vente", counter).write();
        db.get("ventes").push({
          id: venteId,
          numero_facture: `RSC-${String(counter).padStart(5,"0")}`,
          boutique_id: 1,
          boutique_nom: "Boutique Cocody",
          client_nom: ["Marie Koné", "Paul Yao", "Awa Diallo", "Client"][Math.floor(Math.random()*4)],
          remise: 0,
          total,
          mode_paiement: "especes",
          vendeur_id: 1,
          created_at: date.toISOString(),
          lignes: [{ produit_id: prod.id, nom_produit: prod.nom, quantite: qty, prix_unitaire: prod.prix_vente, total_ligne: total }]
        }).write();
      }
    }

    console.log("✅ Données démo initialisées");
  }
}

// ── ROUTES AUTH ──────────────────────────────────────────────
app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.json({ success: false, message: "Email et mot de passe requis" });

  const user = db.get("users").find({ email: email.toLowerCase().trim() }).value();
  if (!user) return res.json({ success: false, message: "Identifiants incorrects" });

  const valid = await bcrypt.compare(password, user.password);
  if (!valid) return res.json({ success: false, message: "Identifiants incorrects" });

  const token = jwt.sign({ id: user.id, email: user.email, role: user.role, nom: user.nom, boutique_id: user.boutique_id }, JWT_SECRET, { expiresIn: "7d" });
  const { password: _, ...safeUser } = user;
  res.json({ success: true, token, user: safeUser });
});

app.post("/api/auth/register", auth, adminOnly, async (req, res) => {
  const { nom, email, password, role, boutique_id } = req.body;
  if (!nom || !email || !password) return res.json({ success: false, message: "Champs requis manquants" });
  if (password.length < 6) return res.json({ success: false, message: "Mot de passe trop court (6 car. min)" });

  const exists = db.get("users").find({ email: email.toLowerCase() }).value();
  if (exists) return res.json({ success: false, message: "Email déjà utilisé" });

  const pwHash = await bcrypt.hash(password, 10);
  const allUsers = db.get("users").value();
  const newId = allUsers.length > 0 ? Math.max(...allUsers.map(u => u.id)) + 1 : 1;

  const newUser = { id: newId, nom, email: email.toLowerCase(), password: pwHash, role: role || "vendeur", boutique_id: boutique_id || null, created_at: new Date().toISOString() };
  db.get("users").push(newUser).write();

  const { password: _, ...safe } = newUser;
  res.json({ success: true, user: safe });
});

app.get("/api/auth/me", auth, (req, res) => {
  const user = db.get("users").find({ id: req.user.id }).value();
  if (!user) return res.json({ success: false });
  const { password: _, ...safe } = user;
  res.json({ success: true, user: safe });
});

app.get("/api/auth/users", auth, adminOnly, (req, res) => {
  const users = db.get("users").value().map(({ password: _, ...u }) => u);
  res.json({ success: true, users });
});

app.put("/api/auth/users/:id", auth, adminOnly, (req, res) => {
  const { role, boutique_id } = req.body;
  db.get("users").find({ id: parseInt(req.params.id) }).assign({ role, boutique_id }).write();
  res.json({ success: true });
});

app.delete("/api/auth/users/:id", auth, adminOnly, (req, res) => {
  db.get("users").remove({ id: parseInt(req.params.id) }).write();
  res.json({ success: true });
});

// ── ROUTES BOUTIQUES ─────────────────────────────────────────
app.get("/api/boutiques", auth, (req, res) => {
  let boutiques = db.get("boutiques").value();
  if (req.user.role === "vendeur" && req.user.boutique_id) {
    boutiques = boutiques.filter(b => b.id == req.user.boutique_id);
  }
  // Calculer CA mois et stats
  const ventes = db.get("ventes").value();
  const produits = db.get("produits").value();
  const now = new Date();
  boutiques = boutiques.map(b => {
    const vMois = ventes.filter(v => v.boutique_id == b.id && new Date(v.created_at).getMonth() === now.getMonth());
    const ca_mois = vMois.reduce((a, v) => a + (v.total || 0), 0);
    const produits_count = produits.filter(p => p.boutique_id == b.id).length;
    return { ...b, ca_mois, produits_count };
  });
  res.json({ success: true, boutiques });
});

app.post("/api/boutiques", auth, adminOnly, (req, res) => {
  const all = db.get("boutiques").value();
  const newId = all.length > 0 ? Math.max(...all.map(b => b.id)) + 1 : 1;
  const boutique = { id: newId, ...req.body, created_at: new Date().toISOString() };
  db.get("boutiques").push(boutique).write();
  res.json({ success: true, boutique });
});

app.put("/api/boutiques/:id", auth, adminOnly, (req, res) => {
  db.get("boutiques").find({ id: parseInt(req.params.id) }).assign(req.body).write();
  res.json({ success: true });
});

app.delete("/api/boutiques/:id", auth, adminOnly, (req, res) => {
  db.get("boutiques").remove({ id: parseInt(req.params.id) }).write();
  res.json({ success: true });
});

// ── ROUTES EMPLOYÉS ──────────────────────────────────────────
app.get("/api/employes", auth, (req, res) => {
  let employes = db.get("employes").value();
  if (req.user.role === "vendeur" && req.user.boutique_id) {
    employes = employes.filter(e => e.boutique_id == req.user.boutique_id);
  }
  res.json({ success: true, employes });
});

app.post("/api/employes", auth, adminOnly, (req, res) => {
  const all = db.get("employes").value();
  const newId = all.length > 0 ? Math.max(...all.map(e => e.id)) + 1 : 1;
  const emp = { id: newId, ...req.body, created_at: new Date().toISOString() };
  db.get("employes").push(emp).write();
  res.json({ success: true, employe: emp });
});

app.put("/api/employes/:id", auth, adminOnly, (req, res) => {
  db.get("employes").find({ id: parseInt(req.params.id) }).assign(req.body).write();
  res.json({ success: true });
});

app.delete("/api/employes/:id", auth, adminOnly, (req, res) => {
  db.get("employes").remove({ id: parseInt(req.params.id) }).write();
  res.json({ success: true });
});

// ── ROUTES PRODUITS ──────────────────────────────────────────
app.get("/api/produits", auth, (req, res) => {
  let produits = db.get("produits").value();
  if (req.user.role === "vendeur" && req.user.boutique_id) {
    produits = produits.filter(p => p.boutique_id == req.user.boutique_id);
  }
  res.json({ success: true, produits });
});

app.post("/api/produits", auth, adminOnly, (req, res) => {
  const all = db.get("produits").value();
  const newId = all.length > 0 ? Math.max(...all.map(p => p.id)) + 1 : 1;
  const prod = { id: newId, ...req.body, created_at: new Date().toISOString() };
  db.get("produits").push(prod).write();
  checkStockAlerte(prod);
  res.json({ success: true, produit: prod });
});

app.put("/api/produits/:id", auth, adminOnly, (req, res) => {
  db.get("produits").find({ id: parseInt(req.params.id) }).assign(req.body).write();
  res.json({ success: true });
});

app.delete("/api/produits/:id", auth, adminOnly, (req, res) => {
  db.get("produits").remove({ id: parseInt(req.params.id) }).write();
  res.json({ success: true });
});

// ── IMPORT PRODUITS ──────────────────────────────────────────
app.post("/api/produits/import", auth, adminOnly, upload.single("file"), (req, res) => {
  const { boutique_id } = req.body;
  if (!req.file) return res.json({ success: false, message: "Fichier manquant" });

  const filePath = req.file.path;
  const ext = req.file.originalname.split(".").pop().toLowerCase();
  let rows = [];
  const errors = [];

  try {
    if (ext === "csv") {
      const content = fs.readFileSync(filePath, "utf8");
      const lines = content.split("\n").filter(l => l.trim());
      const headers = lines[0].split(",").map(h => h.trim().toLowerCase().replace(/['"]/g, ""));
      rows = lines.slice(1).filter(l => l.trim()).map(l => {
        const vals = l.split(",").map(v => v.trim().replace(/^["']|["']$/g, ""));
        const obj = {};
        headers.forEach((h, i) => obj[h] = vals[i] || "");
        return obj;
      });
    } else if (ext === "xlsx" || ext === "xls") {
      try {
        const XLSX = require("xlsx");
        const wb = XLSX.readFile(filePath);
        const ws = wb.Sheets[wb.SheetNames[0]];
        rows = XLSX.utils.sheet_to_json(ws);
      } catch (e) {
        return res.json({ success: false, message: "Erreur lecture Excel. Utilisez le format CSV." });
      }
    }

    const allProduits = db.get("produits").value();
    let nextId = allProduits.length > 0 ? Math.max(...allProduits.map(p => p.id)) + 1 : 1;
    let imported = 0;

    rows.forEach((row, i) => {
      const nom = row.nom || row.Nom || row.NOM;
      if (!nom) { errors.push(`Ligne ${i + 2}: nom manquant`); return; }
      const prod = {
        id: nextId++,
        nom: nom.trim(),
        code_barre: row.code_barre || row.code || row["code-barre"] || "",
        categorie: row.categorie || row.Categorie || "",
        prix_achat: parseFloat(row.prix_achat || row.achat || 0) || 0,
        prix_vente: parseFloat(row.prix_vente || row.vente || row.prix || 0) || 0,
        stock_actuel: parseInt(row.stock_actuel || row.stock || 0) || 0,
        stock_min: parseInt(row.stock_min || row.minimum || 5) || 5,
        boutique_id: parseInt(boutique_id) || 1,
        created_at: new Date().toISOString(),
      };
      db.get("produits").push(prod).write();
      imported++;
    });

    fs.unlinkSync(filePath);
    res.json({ success: true, imported, errors });
  } catch (e) {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    res.json({ success: false, message: "Erreur traitement fichier : " + e.message });
  }
});

// ── ROUTES VENTES ─────────────────────────────────────────────
app.get("/api/ventes", auth, (req, res) => {
  let ventes = db.get("ventes").value();
  const { boutique_id } = req.query;
  if (req.user.role === "vendeur" && req.user.boutique_id) {
    ventes = ventes.filter(v => v.boutique_id == req.user.boutique_id);
  } else if (boutique_id) {
    ventes = ventes.filter(v => v.boutique_id == boutique_id);
  }
  res.json({ success: true, ventes: ventes.slice().reverse() });
});

app.post("/api/ventes", auth, (req, res) => {
  const { boutique_id, client_nom, lignes, remise, mode_paiement } = req.body;
  if (!lignes || lignes.length === 0) return res.json({ success: false, message: "Panier vide" });

  const boutique = db.get("boutiques").find({ id: parseInt(boutique_id) }).value();
  let total = 0;
  const lignesVente = [];

  for (const l of lignes) {
    const prod = db.get("produits").find({ id: parseInt(l.produit_id) }).value();
    if (!prod) return res.json({ success: false, message: `Produit ${l.produit_id} introuvable` });
    if (prod.stock_actuel < l.quantite) return res.json({ success: false, message: `Stock insuffisant pour ${prod.nom}` });
    const totalLigne = prod.prix_vente * l.quantite;
    total += totalLigne;
    lignesVente.push({ produit_id: prod.id, nom_produit: prod.nom, quantite: l.quantite, prix_unitaire: prod.prix_vente, total_ligne: totalLigne });
    // Décrémenter stock
    db.get("produits").find({ id: prod.id }).assign({ stock_actuel: prod.stock_actuel - l.quantite }).write();
    checkStockAlerte(db.get("produits").find({ id: prod.id }).value());
  }

  const totalNet = Math.max(0, total - (parseFloat(remise) || 0));
  const allVentes = db.get("ventes").value();
  const newId = allVentes.length > 0 ? Math.max(...allVentes.map(v => v.id)) + 1 : 1;
  const counter = db.get("counters.vente").value() + 1;
  db.set("counters.vente", counter).write();

  const vente = {
    id: newId,
    numero_facture: `RSC-${String(counter).padStart(5, "0")}`,
    boutique_id: parseInt(boutique_id),
    boutique_nom: boutique?.nom || "",
    client_nom: client_nom || "Client",
    remise: parseFloat(remise) || 0,
    total: totalNet,
    mode_paiement: mode_paiement || "especes",
    vendeur_id: req.user.id,
    lignes: lignesVente,
    created_at: new Date().toISOString(),
  };

  db.get("ventes").push(vente).write();
  res.json({ success: true, vente });
});

// ── ROUTES TRANSFERTS ─────────────────────────────────────────
app.get("/api/transferts", auth, (req, res) => {
  const transferts = db.get("transferts").value().slice().reverse();
  res.json({ success: true, transferts });
});

app.post("/api/transferts", auth, adminOnly, (req, res) => {
  const { produit_id, quantite, boutique_source, boutique_dest, motif } = req.body;

  const prod = db.get("produits").find({ id: parseInt(produit_id) }).value();
  if (!prod) return res.json({ success: false, message: "Produit introuvable" });
  if (prod.boutique_id != boutique_source) return res.json({ success: false, message: "Le produit n'appartient pas à la boutique source" });
  if (prod.stock_actuel < quantite) return res.json({ success: false, message: `Stock insuffisant : ${prod.stock_actuel} disponible(s)` });

  // Décrémenter source
  db.get("produits").find({ id: prod.id }).assign({ stock_actuel: prod.stock_actuel - quantite }).write();

  // Incrémenter ou créer dans destination
  const prodDest = db.get("produits").find({ boutique_id: parseInt(boutique_dest), nom: prod.nom }).value();
  if (prodDest) {
    db.get("produits").find({ id: prodDest.id }).assign({ stock_actuel: prodDest.stock_actuel + parseInt(quantite) }).write();
  } else {
    const all = db.get("produits").value();
    const newId = all.length > 0 ? Math.max(...all.map(p => p.id)) + 1 : 1;
    db.get("produits").push({ ...prod, id: newId, boutique_id: parseInt(boutique_dest), stock_actuel: parseInt(quantite), created_at: new Date().toISOString() }).write();
  }

  const all = db.get("transferts").value();
  const newId = all.length > 0 ? Math.max(...all.map(t => t.id)) + 1 : 1;
  const transfert = {
    id: newId,
    produit_id: parseInt(produit_id),
    produit_nom: prod.nom,
    quantite: parseInt(quantite),
    boutique_source: parseInt(boutique_source),
    boutique_dest: parseInt(boutique_dest),
    motif: motif || "",
    statut: "effectué",
    user_id: req.user.id,
    created_at: new Date().toISOString(),
  };
  db.get("transferts").push(transfert).write();
  res.json({ success: true, transfert });
});

// ── ROUTES INVENTAIRE ─────────────────────────────────────────
app.post("/api/inventaire", auth, (req, res) => {
  const { boutique_id, lignes } = req.body;
  const all = db.get("inventaires").value();
  const newId = all.length > 0 ? Math.max(...all.map(i => i.id)) + 1 : 1;

  // Mettre à jour les stocks
  let ecarts = [];
  (lignes || []).forEach(l => {
    const prod = db.get("produits").find({ id: parseInt(l.produit_id) }).value();
    if (prod && l.stock_reel !== l.stock_theorique) {
      db.get("produits").find({ id: prod.id }).assign({ stock_actuel: parseInt(l.stock_reel) }).write();
      ecarts.push({ produit_id: prod.id, nom: prod.nom, stock_avant: l.stock_theorique, stock_apres: l.stock_reel, ecart: l.stock_reel - l.stock_theorique });
    }
  });

  const inventaire = {
    id: newId,
    boutique_id: parseInt(boutique_id) || null,
    ecarts,
    nb_produits: (lignes || []).length,
    nb_ecarts: ecarts.length,
    user_id: req.user.id,
    created_at: new Date().toISOString(),
  };
  db.get("inventaires").push(inventaire).write();
  res.json({ success: true, inventaire });
});

// ── ROUTES RAPPORTS ───────────────────────────────────────────
app.get("/api/rapports", auth, adminOnly, (req, res) => {
  const { boutique_id, periode } = req.query;
  const now = new Date();
  let dateDebut = new Date();

  switch (periode) {
    case "jour": dateDebut.setHours(0, 0, 0, 0); break;
    case "semaine": dateDebut.setDate(now.getDate() - 7); break;
    case "trimestre": dateDebut.setMonth(now.getMonth() - 3); break;
    case "annee": dateDebut.setFullYear(now.getFullYear(), 0, 1); break;
    default: dateDebut.setDate(1); dateDebut.setHours(0, 0, 0, 0); // mois
  }

  let ventes = db.get("ventes").value().filter(v => new Date(v.created_at) >= dateDebut);
  if (boutique_id) ventes = ventes.filter(v => v.boutique_id == boutique_id);

  const ca_total = ventes.reduce((a, v) => a + (v.total || 0), 0);
  const nb_ventes = ventes.length;
  const panier_moyen = nb_ventes > 0 ? ca_total / nb_ventes : 0;

  // Regrouper par jour
  const byDay = {};
  ventes.forEach(v => {
    const d = v.created_at.slice(0, 10);
    if (!byDay[d]) byDay[d] = { date: d, count: 0, total: 0 };
    byDay[d].count++;
    byDay[d].total += v.total || 0;
  });
  const ventes_par_jour = Object.values(byDay).sort((a, b) => a.date.localeCompare(b.date));

  // Top produits
  const prodMap = {};
  ventes.forEach(v => (v.lignes || []).forEach(l => {
    const k = l.nom_produit;
    if (!prodMap[k]) prodMap[k] = { nom_produit: k, quantite: 0, chiffre_affaires: 0 };
    prodMap[k].quantite += l.quantite;
    prodMap[k].chiffre_affaires += l.total_ligne;
  }));
  const top_produits = Object.values(prodMap).sort((a, b) => b.chiffre_affaires - a.chiffre_affaires).slice(0, 10);

  res.json({ success: true, rapport: { ca_total, nb_ventes, panier_moyen, ventes_par_jour, top_produits } });
});

// ── ROUTES STATS ──────────────────────────────────────────────
app.get("/api/stats/global", auth, (req, res) => {
  const ventes = db.get("ventes").value();
  const produits = db.get("produits").value();
  const boutiques = db.get("boutiques").value();
  const employes = db.get("employes").value();
  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  const vJour = ventes.filter(v => v.created_at.slice(0, 10) === today);
  const vMois = ventes.filter(v => new Date(v.created_at).getMonth() === now.getMonth());
  const ca_jour = vJour.reduce((a, v) => a + v.total, 0);
  const ca_mois = vMois.reduce((a, v) => a + v.total, 0);

  // 7 derniers jours
  const ventes_par_jour = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const dd = d.toISOString().slice(0, 10);
    const total = ventes.filter(v => v.created_at.slice(0, 10) === dd).reduce((a, v) => a + v.total, 0);
    ventes_par_jour.push({ date: dd, total });
  }

  const prodMap = {};
  vMois.forEach(v => (v.lignes || []).forEach(l => {
    if (!prodMap[l.nom_produit]) prodMap[l.nom_produit] = { nom: l.nom_produit, total: 0 };
    prodMap[l.nom_produit].total += l.total_ligne;
  }));
  const top_produits = Object.values(prodMap).sort((a, b) => b.total - a.total).slice(0, 5);

  res.json({
    success: true,
    stats: {
      ca_jour, ca_mois,
      ventes_jour: vJour.length,
      produits_total: produits.length,
      produits_alerte: produits.filter(p => p.stock_actuel <= p.stock_min).length,
      boutiques_total: boutiques.length,
      employes_total: employes.length,
      ventes_par_jour,
      top_produits,
    }
  });
});

app.get("/api/stats/boutique/:id", auth, (req, res) => {
  const bid = parseInt(req.params.id);
  const ventes = db.get("ventes").value().filter(v => v.boutique_id === bid);
  const produits = db.get("produits").value().filter(p => p.boutique_id === bid);
  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  const vJour = ventes.filter(v => v.created_at.slice(0, 10) === today);
  const vMois = ventes.filter(v => new Date(v.created_at).getMonth() === now.getMonth());

  const ventes_par_jour = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const dd = d.toISOString().slice(0, 10);
    const total = ventes.filter(v => v.created_at.slice(0, 10) === dd).reduce((a, v) => a + v.total, 0);
    ventes_par_jour.push({ date: dd, total });
  }

  res.json({
    success: true,
    stats: {
      ca_jour: vJour.reduce((a, v) => a + v.total, 0),
      ca_mois: vMois.reduce((a, v) => a + v.total, 0),
      ventes_jour: vJour.length,
      produits_total: produits.length,
      produits_alerte: produits.filter(p => p.stock_actuel <= p.stock_min).length,
      ventes_par_jour,
      top_produits: [],
    }
  });
});

// ── NOTIFICATIONS ─────────────────────────────────────────────
app.get("/api/notifications", auth, (req, res) => {
  let notifs = db.get("notifications").value().filter(n => !n.lue);
  const { boutique_id } = req.query;
  if (boutique_id) notifs = notifs.filter(n => n.boutique_id == boutique_id);
  res.json({ success: true, notifications: notifs.slice().reverse() });
});

app.put("/api/notifications/:id", auth, (req, res) => {
  db.get("notifications").find({ id: parseInt(req.params.id) }).assign({ lue: true }).write();
  res.json({ success: true });
});

app.post("/api/notifications/lire-tout", auth, (req, res) => {
  db.get("notifications").value().forEach(n => {
    db.get("notifications").find({ id: n.id }).assign({ lue: true }).write();
  });
  res.json({ success: true });
});

// Trafic boutique
app.post("/api/boutiques/:id/trafic", auth, (req, res) => {
  const { entrees } = req.body;
  const all = db.get("trafic").value();
  const newId = all.length > 0 ? Math.max(...all.map(t => t.id)) + 1 : 1;
  const t = { id: newId, boutique_id: parseInt(req.params.id), entrees: parseInt(entrees) || 0, date: new Date().toISOString().slice(0, 10), created_at: new Date().toISOString() };
  db.get("trafic").push(t).write();
  res.json({ success: true, trafic: t });
});

// ── HELPER ALERTE STOCK ───────────────────────────────────────
function checkStockAlerte(prod) {
  if (!prod || prod.stock_actuel > prod.stock_min) return;
  const boutique = db.get("boutiques").find({ id: prod.boutique_id }).value();
  const notifs = db.get("notifications").value();
  const recent = notifs.find(n => n.type === "alerte_stock" && n.message?.includes(prod.nom) && !n.lue);
  if (!recent) {
    const all = db.get("notifications").value();
    const newId = all.length > 0 ? Math.max(...all.map(n => n.id)) + 1 : 1;
    db.get("notifications").push({
      id: newId,
      type: "alerte_stock",
      message: `Stock ${prod.stock_actuel === 0 ? "épuisé" : "faible"} : ${prod.nom} (${prod.stock_actuel} unité(s))`,
      boutique_id: prod.boutique_id,
      boutique_nom: boutique?.nom || "",
      lue: false,
      created_at: new Date().toISOString(),
    }).write();
  }
}

// ── ROUTE SANTÉ ───────────────────────────────────────────────
app.get("/api/health", (req, res) => {
  res.json({ success: true, version: "6.0.0", message: "ShopTrack Pro v3 — Online" });
});

// ── DÉMARRAGE ─────────────────────────────────────────────────
initDemoData().then(() => {
  app.listen(PORT, () => {
    console.log(`\n🚀 ShopTrack Pro v6 démarré sur http://localhost:${PORT}`);
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    console.log("  Admin : admin@shoptrack.ci | Admin1234");
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  });
}).catch(console.error);
