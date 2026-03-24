const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: 'c:/Users/User/OneDrive/Desktop/SISTEMAS/WA LABS SENDER/.env.local' });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

async function checkRealtime() {
  console.log('Checking Realtime status for table: messages...');
  // This is a bit tricky to check via API, but we can try to query the schema
  const { data, error } = await supabase.rpc('get_realtime_status', { table_name: 'messages' }).catch(err => ({ error: err }));
  
  if (error) {
    console.log('RPC not found or failed. Trying direct query of publication...');
    // Usually only possible with service role or postgres directly
    // Let's just try to subscribe and see if it works.
    const channel = supabase.channel('test-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => {})
      .subscribe((status) => {
        console.log('Subscription status:', status);
        process.exit(0);
      });
      
    setTimeout(() => {
        console.log('Subscription timeout. Realtime might be disabled or blocked.');
        process.exit(1);
    }, 5000);
  } else {
    console.log('Realtime Data:', data);
  }
}

checkRealtime();
