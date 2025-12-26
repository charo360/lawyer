// Test Supabase connection with the JS client
const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://gaofmaltbysukzkfrccn.supabase.co';
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdhb2ZtYWx0YnlzdWt6a2ZyY2NuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3MzQ4NTk4NTksImV4cCI6MjA1MDQzNTg1OX0.B-5FTndPtpLpKqoaBmO_lg_kAIgKGPs';

const supabase = createClient(supabaseUrl, supabaseKey);

async function testConnection() {
  try {
    console.log('Testing Supabase connection...');
    
    // Test with a simple query
    const { data, error } = await supabase
      .from('users')
      .select('count')
      .limit(1);
    
    if (error) {
      console.error('Error:', error.message);
    } else {
      console.log('✅ Supabase connection successful!');
      console.log('Data:', data);
    }
  } catch (err) {
    console.error('❌ Connection failed:', err.message);
  }
}

testConnection();
