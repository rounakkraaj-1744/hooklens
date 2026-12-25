# MongoDB deployment

HookLens uses MongoDB transactions for webhook event ingestion and endpoint creation. Production MongoDB must therefore run as a replica set or a sharded cluster; a standalone `mongod` is not supported. A single-node replica set is sufficient for local or single-server deployments. Configure the application connection string to connect to the replica set primary and include the replica set name where required.

The integration test suite starts an ephemeral one-member WiredTiger replica set with `MongoMemoryReplSet`, so the tests exercise real transaction semantics.
