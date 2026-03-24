const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();
require('dotenv').config({ path: './.env.local' });

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function watch() {
  console.log('Watching messages table for the last 5 minutes...');
  const fiveMinsAgo = new Date(Date.now() - 5 * 60000).toISOString();
  
  const { data, error } = await supabase
    .from('messages')
    .select('*, contacts(name, remote_id)')
    .gt('timestamp', fiveMinsAgo)
    .order('timestamp', { ascending: false });

  if (error) {
    console.error('Error:', error.message);
    return;
  }

  console.log(`Found ${data.length} recent messages.`);
  data.forEach(m => {
    console.log(`[${m.timestamp}] From ${m.contacts?.name || m.contacts?.remote_id}: ${m.body.slice(0, 30)}`);
  });
}
watch();
