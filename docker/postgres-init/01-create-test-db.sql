-- POSTGRES_DB only creates one database at container init; the test
-- suite needs its own so `npm test` doesn't touch your dev data.
CREATE DATABASE banking_test;
