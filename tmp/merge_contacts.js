const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: 'c:/Users/User/OneDrive/Desktop/SISTEMAS/WA LABS SENDER/.env.local' });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

/**
 * Extract the BASE 8-digit number from any variant:
 *   5541984860317 -> 84860317
 *   554184860317  -> 84860317
 *   4184860317    -> 84860317
 *   984860317     -> 84860317
 *   84860317      -> 84860317
 */
function getBaseNumber(remoteId) {
    const num = remoteId.split('@')[0].replace(/\D/g, '');
    // Take the last 8 digits — that's the unique local number
    return num.slice(-8);
}

async function mergeAll() {
  console.log('=== NUCLEAR MERGE: Unify ALL variants of same number ===\n');
  
  const { data: contacts, error } = await supabase.from('contacts').select('*');
  if (error) { console.error(error); return; }

  // Group contacts by their base 8-digit number + instance_id
  const groups = {};
  contacts.forEach(c => {
    if (c.remote_id.includes('@g.us') || c.remote_id.includes('@newsletter') || c.remote_id.includes('@lid')) return;
    const base = getBaseNumber(c.remote_id);
    const key = `${c.instance_id}:${base}`;
    if (!groups[key]) groups[key] = [];
    groups[key].push(c);
  });

  // Process each group that has duplicates
  for (const key in groups) {
    const cluster = groups[key];
    if (cluster.length < 2) continue;

    console.log(`\nDuplicate cluster for base "${key}":`);
    cluster.forEach(c => console.log(`  ${c.id} | ${c.remote_id} | msgs?`));

    // Pick canonical: prefer the one with most complete JID (13-digit with 9)
    // Sort by remote_id length descending, prefer ones with @s.whatsapp.net
    cluster.sort((a, b) => {
      const aNum = a.remote_id.split('@')[0].length;
      const bNum = b.remote_id.split('@')[0].length;
      return bNum - aNum; // Longest number first
    });
    
    const canonical = cluster[0];
    const dupes = cluster.slice(1);

    console.log(`  KEEPING: ${canonical.id} (${canonical.remote_id})`);

    for (const dupe of dupes) {
      console.log(`  MERGING: ${dupe.id} (${dupe.remote_id}) -> ${canonical.id}`);

      // Move messages
      const { error: msgErr } = await supabase
        .from('messages')
        .update({ contact_id: canonical.id })
        .eq('contact_id', dupe.id);
      
      if (msgErr) {
        console.error(`    Error moving messages:`, msgErr.message);
        continue;
      }

      // Delete duplicate contact
      const { error: delErr } = await supabase
        .from('contacts')
        .delete()
        .eq('id', dupe.id);
      
      if (delErr) {
        console.error(`    Error deleting:`, delErr.message);
      } else {
        console.log(`    Deleted ${dupe.id}`);
      }
    }
  }

  // Verify final state
  const { data: final } = await supabase.from('contacts').select('id, remote_id, name').not('remote_id', 'ilike', '%@g.us').not('remote_id', 'ilike', '%@newsletter');
  console.log('\n=== FINAL CONTACTS (non-group) ===');
  final?.forEach(c => console.log(`  ${c.id} | ${c.remote_id} | ${c.name}`));

  // Count messages for remaining contacts
  for (const c of (final || [])) {
    const { count } = await supabase.from('messages').select('id', { count: 'exact' }).eq('contact_id', c.id);
    console.log(`    -> ${count} messages`);
  }

  console.log('\n=== MERGE COMPLETE ===');
}

mergeAll();
