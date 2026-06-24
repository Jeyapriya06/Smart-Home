const { Client } = require('pg');
const c = new Client({connectionString: 'postgresql://postgres:Priya@627@localhost:5432/ksapp'});
c.connect()
  .then(() => c.query('SELECT column_name FROM information_schema.columns WHERE table_name = $1', ['family_members']))
  .then(res => console.log(res.rows))
  .catch(console.error)
  .finally(() => c.end());
