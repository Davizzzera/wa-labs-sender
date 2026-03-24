const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: '.env.local' });

async function check() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  
  const { data, error } = await supabase.from('campaigns').select('id').limit(1);
  if (error) {
    console.log('Campaigns table does not exist or error:', error.message);
  } else {
    console.log('Campaigns table exists.');
  }
}
check();
