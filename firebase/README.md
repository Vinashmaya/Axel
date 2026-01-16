# WeAuto HMLR Firebase Integration

This directory contains the Firebase components for the WeAuto HMLR (Hierarchical Memory with Long-term Retention) Multi-Tenant System.

## 🏗️ Architecture Overview

```
firebase/
├── scripts/
│   └── migrate_vehicles.js    # Vehicle data migration script
├── src/
│   └── rbac.ts                # TypeScript RBAC utilities
├── firestore.bronze-heron.rules  # 5-Level RBAC security rules
├── firebase.json              # Firebase configuration
└── package.json               # Node.js dependencies
```

## 🔐 5-Level RBAC Permission Hierarchy

| Level | Role | Scope | Key Permissions |
|-------|------|-------|-----------------|
| **L1** | Platform Admin | Global | Full CRUD, user management, database lifecycle |
| **L2** | Group Admin | Dealer Group | System prompts, group-wide configs, cross-store reporting |
| **L3** | Dealer Admin | Single Store | Inventory sync, AI config, store-level staff management |
| **L4** | AI Specialist | Store Subset | AI persona config, playground testing |
| **L5** | Sales/Service Agent | Assigned Store | Chat logs, customer interaction, read-only inventory |

## 🚀 Quick Start

### 1. Install Dependencies

```bash
cd firebase
npm install
```

### 2. Set Up Configuration

```bash
# Copy the example environment file
cp .env.example .env

# Edit .env with your values
```

### 3. Add Service Account Key

1. Go to [Firebase Console](https://console.firebase.google.com)
2. Select project `guess-63e3d`
3. Navigate to **Project Settings** → **Service Accounts**
4. Click **Generate New Private Key**
5. Save the file as `service-account-key.json` in this directory

> ⚠️ **NEVER commit the service account key to version control!**

### 4. Run Migration (Dry Run First)

```bash
# Preview migration without writing
npm run migrate:dry

# Run actual migration
npm run migrate
```

### 5. Deploy Security Rules

```bash
# Deploy Firestore rules to guess-63e3d
npm run deploy:rules
```

## 📁 File Reference

### `migrate_vehicles.js`

Migrates vehicles from the legacy `(default)` database to `bronze-heron`.

**Features:**
- Batch processing (500 documents per commit)
- Document enrichment (`storeId`, `groupId`, `migratedAt`, `migratedFrom`)
- Dry-run mode for preview
- Progress logging

**Environment Variables:**
| Variable | Description | Default |
|----------|-------------|---------|
| `GOOGLE_APPLICATION_CREDENTIALS` | Path to service account key | `./service-account-key.json` |
| `FIREBASE_PROJECT_ID` | Firebase project ID | `guess-63e3d` |
| `SOURCE_DATABASE` | Source database ID | `(default)` |
| `TARGET_DATABASE` | Target database ID | `bronze-heron` |
| `DEFAULT_GROUP_ID` | Default group for migrated vehicles | `default-group` |
| `DEFAULT_STORE_ID` | Default store for migrated vehicles | `default-store` |

### `firestore.bronze-heron.rules`

Firestore security rules implementing the 5-Level RBAC hierarchy.

**Protected Collections:**
- `/users/{userId}` - User profiles with role assignments
- `/stores/{storeId}` - Store configurations
- `/groups/{groupId}` - Dealer group configurations
- `/system_config/` - Global AI settings and prompts
- `/vehicles/{vehicleId}` - Vehicle inventory
- `/ai_config/{configId}` - AI persona configurations
- `/chat_logs/{chatId}` - Customer conversation logs
- `/users/{userId}/memory/` - HMLR user memory storage
- `/reflective_memory/` - Synthesized reflective memories
- `/playground_sessions/` - AI testing sessions

### `rbac.ts`

TypeScript utilities for role-based access control.

**Exports:**
```typescript
// Enums
RoleLevel        // L1-L5 numeric levels

// Types
RoleName         // "platform_admin" | "group_admin" | ...
UserProfile      // User document structure
Store            // Store document structure
DealerGroup      // Group document structure

// Functions
hasPermission(role, requiredLevel)    // Check role meets level requirement
canAccessGroup(user, groupId)         // Check group access
canAccessStore(user, storeId, groupId) // Check store access with inheritance
getRoleDisplayName(role)              // Human-readable role name
getRoleLevel(role)                    // Get numeric level for role
validateUserProfile(user)             // Validate user profile completeness
```

## 🧪 Testing Rules

Use the [Firebase Console Rules Playground](https://console.firebase.google.com/project/guess-63e3d/firestore/rules) to test rules:

1. Select a collection path (e.g., `/vehicles/test-vehicle-1`)
2. Choose operation type (read, write, create, update, delete)
3. Set authentication context with user UID
4. Run simulation

## 📝 Agent Team

This module was created by the **WeAuto Operations Team**:

- **PRIME** - Architect & Project Manager
- **FORGE** - Backend & Data Engineer
- **SENTINEL** - Security & Auth Specialist
- **CANVAS** - Frontend & UX Developer

See `../agents.md` for the full action ledger.
