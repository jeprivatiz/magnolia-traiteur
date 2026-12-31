'use strict';
/*
 * Une seule fois (Jean-Luc, 2026-12-31 : « efface dans les opportunités toutes les demandes pour les réveillons de ce soir qui ne sont
 * pas signées ») : les 21 demandes du 31 décembre 2026 relevées une par une partent dans la corbeille (Équipe & activité › Supprimés,
 * restaurables), comme avec le bouton « Effacer » des opportunités.
 *  - revérifié au moment d'effacer : un accord, un devis signé, une facture ou une dépense arrivés entre-temps gardent la fiche ;
 *  - les devis, les fiches clients et les e-mails ne bougent pas ; rien n'est envoyé au client.
 * Résultat dans _migr/reveillonNonSignes1.
 */
const CLE = '_migr/reveillonNonSignes1', JOUR = '2026-12-31', PAR = 'Claude (demande de Jean-Luc)';
const IDS = ['d_qLderEETZac', 'd_Voe_x7Mgv8Q', 'd_MxpXCMlGW74', 'd_4-0QnYOw8T0', 'd_eOomtNysuTE', 'd_ZWqFRYPD77k', 'd_vUTyAPAhiMY',
  'd_td4zfaxjNso', 'd_HZ2OBlWQ_Is', 'd_bau6BTZXZFY', 'd_woD97lj6ixA', 'd_M51MBeY61aA', 'd_vU61C7-PuPw', 'd_48tg_VgDLVE', 'd_y-MR28Ypr9E',
  'd_B9uqzCyHvYQ', 'd_24hq2AoPzRI', 'd_fQu4swbOadM', 'd_UZqxjaHkZt8', 'd_GBRUKnEKPyw', 'd_Me7PUlOWZlA'];

/* ajoutée le même jour, sur l'accord de Jean-Luc : la conférence de Thayaparan KANDIAH (R-2026-0239) */
const SUITE = { cle: '_migr/reveillonNonSignes2', liste: ['d_VImBL5SQgU4'] };

async function effacer({ store, audit, log = console, cle = CLE, liste = IDS }) {
  if (await store.get(cle)) return null;
  const tous = async c => (await store.list(c)).map(x => ({ ...x.data, id: x.id }));
  const [devis, factures, depenses] = await Promise.all(['devis', 'factures', 'depenses'].map(tous));
  const effacees = [], gardees = [];
  for (const id of liste) {
    const d = await store.get('demandes/' + id); if (!d) continue;
    const siens = devis.filter(v => v.demandeId === id), ids = new Set(siens.map(v => v.id));
    const pourquoi = d.evenement?.date !== JOUR ? 'date changée'
      : ['accord', 'reserve', 'termine'].includes(d.statut) ? 'accord du client'
        : siens.some(v => v.statut === 'accepte') ? 'devis signé'
          : factures.some(f => f.demandeId === id || ids.has(f.devisId)) ? 'facture'
            : depenses.some(x => x.demandeId === id) ? 'dépenses notées' : '';
    const ligne = { id, ref: d.ref || '', nom: d.contact?.nom || '' };
    if (pourquoi) { gardees.push({ ...ligne, pourquoi }); continue; }
    await store.set(`_corbeille/demandes-${id}-${Date.now()}`, { path: 'demandes/' + id, data: d, par: PAR, at: new Date().toISOString() });
    await store.delete('demandes/' + id);
    audit?.({ name: PAR }, 'suppression (corbeille)', 'demandes/' + id, [ligne.ref, ligne.nom].filter(Boolean).join(' · '));
    effacees.push(ligne);
  }
  await store.set(cle, { at: new Date().toISOString(), effacees, gardees });
  log.log?.(`[demarrage] demandes du réveillon non signées effacées : ${effacees.length}, gardées : ${gardees.length}`);
  return { effacees, gardees };
}
module.exports = { effacer, CLE, IDS, SUITE };
