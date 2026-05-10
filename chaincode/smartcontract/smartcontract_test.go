package smartcontract_test

import (
	"encoding/json"
	"fmt"
	"testing"
	"time"

	"github.com/hyperledger/fabric-chaincode-go/v2/shim"
	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
	"github.com/hyperledger/fabric-protos-go-apiv2/ledger/queryresult"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/types/known/timestamppb"

	"github.com/timur/vintana/chaincode/smartcontract"
	"github.com/timur/vintana/chaincode/smartcontract/mocks"
)

//go:generate counterfeiter -o mocks/transaction.go -fake-name TransactionContext . transactionContext
type transactionContext interface {
	contractapi.TransactionContextInterface
}

//go:generate counterfeiter -o mocks/chaincodestub.go -fake-name ChaincodeStub . chaincodeStub
type chaincodeStub interface {
	shim.ChaincodeStubInterface
}

//go:generate counterfeiter -o mocks/statequeryiterator.go -fake-name StateQueryIterator . stateQueryIterator
type stateQueryIterator interface {
	shim.StateQueryIteratorInterface
}

// fakeWorldState backs PutState/GetState with an in-memory map so transfer
// and provenance tests can observe the persisted JSON.
type fakeWorldState struct {
	data map[string][]byte
}

func newFakeWorldState() *fakeWorldState {
	return &fakeWorldState{data: map[string][]byte{}}
}

func (f *fakeWorldState) put(key string, value []byte) error {
	cp := make([]byte, len(value))
	copy(cp, value)
	f.data[key] = cp
	return nil
}

func (f *fakeWorldState) get(key string) ([]byte, error) {
	v, ok := f.data[key]
	if !ok {
		return nil, nil
	}
	cp := make([]byte, len(v))
	copy(cp, v)
	return cp, nil
}

// buildContext wires a stub + transaction context with sane defaults so each
// test only overrides what it cares about.
func buildContext(t *testing.T, mspID, callerID string, world *fakeWorldState) (*mocks.TransactionContext, *mocks.ChaincodeStub) {
	t.Helper()
	stub := &mocks.ChaincodeStub{}
	ctx := &mocks.TransactionContext{}
	ctx.GetStubReturns(stub)

	identity := &mocks.ClientIdentity{
		MSPIDValue: mspID,
		IDValue:    callerID,
	}
	ctx.GetClientIdentityReturns(identity)

	stub.PutStateCalls(world.put)
	stub.GetStateCalls(world.get)

	ts := timestamppb.New(time.Date(2026, 5, 10, 12, 0, 0, 0, time.UTC))
	stub.GetTxTimestampReturns(ts, nil)
	stub.GetTxIDReturns("tx-fake-001")

	return ctx, stub
}

func TestRegisterArtifact_RequiresRegistrarMSP(t *testing.T) {
	world := newFakeWorldState()
	ctx, _ := buildContext(t, "Org2MSP", "user1@org2", world)

	cc := smartcontract.SmartContract{}
	_, err := cc.RegisterArtifact(ctx, "abc123", "SHA-256", "Lange", "Migrant", 1936, "gelatin silver", "28x36", "alice")
	require.Error(t, err)
	require.Contains(t, err.Error(), "MSP")
}

func TestRegisterArtifact_HappyPath(t *testing.T) {
	world := newFakeWorldState()
	ctx, _ := buildContext(t, smartcontract.RegistrarMSPID, "Admin@org1", world)

	cc := smartcontract.SmartContract{}
	a, err := cc.RegisterArtifact(ctx, "ABC123", "SHA-256", "Lange", "Migrant Mother", 1936, "gelatin silver", "28x36", "alice")
	require.NoError(t, err)
	require.NotNil(t, a)
	require.Equal(t, "ART-2026-00001", a.ID)
	require.Equal(t, "abc123", a.ImageHash) // lower-cased
	require.Equal(t, smartcontract.StatusRegistered, a.Status)
	require.Equal(t, "alice", a.CurrentOwner)
	require.Equal(t, smartcontract.RegistrarMSPID, a.RegistrarID)
	require.Empty(t, a.Provenance)

	// Counter must be persisted; second registration increments to 00002
	a2, err := cc.RegisterArtifact(ctx, "DEF456", "SHA-256", "Adams", "Moonrise", 1941, "gelatin silver", "40x50", "bob")
	require.NoError(t, err)
	require.Equal(t, "ART-2026-00002", a2.ID)
}

func TestRegisterArtifact_ValidatesInputs(t *testing.T) {
	world := newFakeWorldState()
	ctx, _ := buildContext(t, smartcontract.RegistrarMSPID, "Admin@org1", world)

	cc := smartcontract.SmartContract{}
	cases := []struct {
		name        string
		hash, alg   string
		author      string
		title       string
		year        int
		owner       string
		expectMatch string
	}{
		{"empty hash", "", "SHA-256", "Lange", "Migrant", 1936, "alice", "imageHash"},
		{"empty alg", "abc", "", "Lange", "Migrant", 1936, "alice", "hashAlgorithm"},
		{"empty author", "abc", "SHA-256", "", "Migrant", 1936, "alice", "author и title"},
		{"empty title", "abc", "SHA-256", "Lange", "", 1936, "alice", "author и title"},
		{"empty owner", "abc", "SHA-256", "Lange", "Migrant", 1936, "", "ownerID"},
		{"year too low", "abc", "SHA-256", "Lange", "Migrant", 1700, "alice", "year"},
		{"year too high", "abc", "SHA-256", "Lange", "Migrant", 2200, "alice", "year"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			_, err := cc.RegisterArtifact(ctx, c.hash, c.alg, c.author, c.title, c.year, "tech", "dim", c.owner)
			require.Error(t, err)
			require.Contains(t, err.Error(), c.expectMatch)
		})
	}
}

func TestVerifyArtifact_MatchAndMismatch(t *testing.T) {
	world := newFakeWorldState()
	ctx, _ := buildContext(t, smartcontract.RegistrarMSPID, "Admin@org1", world)
	cc := smartcontract.SmartContract{}

	_, err := cc.RegisterArtifact(ctx, "ABC123", "SHA-256", "Lange", "Migrant Mother", 1936, "gelatin silver", "28x36", "alice")
	require.NoError(t, err)

	// match — note we deliberately submit upper-case to assert normalisation
	res, err := cc.VerifyArtifact(ctx, "ART-2026-00001", "ABC123")
	require.NoError(t, err)
	require.True(t, res.Match)
	require.Equal(t, "ПОДЛИННО", res.Verdict)
	require.NotNil(t, res.Artifact)

	// mismatch
	res, err = cc.VerifyArtifact(ctx, "ART-2026-00001", "deadbeef")
	require.NoError(t, err)
	require.False(t, res.Match)
	require.Equal(t, "ПОДДЕЛКА", res.Verdict)
}

func TestTransferArtifact_RegistrarNotaryMode(t *testing.T) {
	world := newFakeWorldState()
	ctx, _ := buildContext(t, smartcontract.RegistrarMSPID, "Admin@org1", world)
	cc := smartcontract.SmartContract{}

	_, err := cc.RegisterArtifact(ctx, "ABC123", "SHA-256", "Lange", "Migrant Mother", 1936, "gelatin silver", "28x36", "alice")
	require.NoError(t, err)

	updated, err := cc.TransferArtifact(ctx, "ART-2026-00001", "bob")
	require.NoError(t, err)
	require.Equal(t, "bob", updated.CurrentOwner)
	require.Len(t, updated.Provenance, 1)
	require.Equal(t, "alice", updated.Provenance[0].From)
	require.Equal(t, "bob", updated.Provenance[0].To)
	require.Equal(t, "tx-fake-001", updated.Provenance[0].TxHash)

	// chained transfer extends provenance
	updated, err = cc.TransferArtifact(ctx, "ART-2026-00001", "carol")
	require.NoError(t, err)
	require.Equal(t, "carol", updated.CurrentOwner)
	require.Len(t, updated.Provenance, 2)
	require.Equal(t, "bob", updated.Provenance[1].From)
	require.Equal(t, "carol", updated.Provenance[1].To)
}

func TestTransferArtifact_RejectsForeignMSPThatIsNotOwner(t *testing.T) {
	world := newFakeWorldState()
	// Register from Org1 (registrar)
	registrarCtx, _ := buildContext(t, smartcontract.RegistrarMSPID, "Admin@org1", world)
	cc := smartcontract.SmartContract{}
	_, err := cc.RegisterArtifact(registrarCtx, "ABC123", "SHA-256", "Lange", "Migrant Mother", 1936, "gelatin silver", "28x36", "alice")
	require.NoError(t, err)

	// Now an Org2 user who is not the owner tries to transfer — must be rejected
	attackerCtx, _ := buildContext(t, "Org2MSP", "mallory@org2", world)
	_, err = cc.TransferArtifact(attackerCtx, "ART-2026-00001", "mallory")
	require.Error(t, err)
	require.Contains(t, err.Error(), "передача запрещена")
}

func TestTransferArtifact_AcceptsOwnerWhenIDMatches(t *testing.T) {
	world := newFakeWorldState()
	registrarCtx, _ := buildContext(t, smartcontract.RegistrarMSPID, "Admin@org1", world)
	cc := smartcontract.SmartContract{}

	// register with owner == an X.509-style identity string
	_, err := cc.RegisterArtifact(registrarCtx, "ABC", "SHA-256", "Lange", "Migrant", 1936, "tech", "dim", "x509::CN=alice@org2::CN=ca.org2")
	require.NoError(t, err)

	// owner from Org2 with matching ID transfers — must succeed
	ownerCtx, _ := buildContext(t, "Org2MSP", "x509::CN=alice@org2::CN=ca.org2", world)
	updated, err := cc.TransferArtifact(ownerCtx, "ART-2026-00001", "bob")
	require.NoError(t, err)
	require.Equal(t, "bob", updated.CurrentOwner)
}

func TestReadArtifact_NotFound(t *testing.T) {
	world := newFakeWorldState()
	ctx, _ := buildContext(t, smartcontract.RegistrarMSPID, "Admin@org1", world)
	cc := smartcontract.SmartContract{}
	_, err := cc.ReadArtifact(ctx, "ART-DOES-NOT-EXIST")
	require.Error(t, err)
	require.Contains(t, err.Error(), "не найден")
}

func TestArtifactExists(t *testing.T) {
	world := newFakeWorldState()
	ctx, _ := buildContext(t, smartcontract.RegistrarMSPID, "Admin@org1", world)
	cc := smartcontract.SmartContract{}

	exists, err := cc.ArtifactExists(ctx, "ART-2026-00001")
	require.NoError(t, err)
	require.False(t, exists)

	_, err = cc.RegisterArtifact(ctx, "ABC", "SHA-256", "Lange", "Migrant", 1936, "tech", "dim", "alice")
	require.NoError(t, err)

	exists, err = cc.ArtifactExists(ctx, "ART-2026-00001")
	require.NoError(t, err)
	require.True(t, exists)
}

func TestGetAllArtifacts(t *testing.T) {
	world := newFakeWorldState()
	ctx, stub := buildContext(t, smartcontract.RegistrarMSPID, "Admin@org1", world)
	cc := smartcontract.SmartContract{}

	first := smartcontract.Artifact{ID: "ART-2026-00001", Author: "Lange"}
	second := smartcontract.Artifact{ID: "ART-2026-00002", Author: "Adams"}
	firstBytes, _ := json.Marshal(first)
	secondBytes, _ := json.Marshal(second)

	iterator := &mocks.StateQueryIterator{}
	iterator.HasNextReturnsOnCall(0, true)
	iterator.HasNextReturnsOnCall(1, true)
	iterator.HasNextReturnsOnCall(2, true)
	iterator.HasNextReturnsOnCall(3, false)
	iterator.NextReturnsOnCall(0, &queryresult.KV{Key: "ART-2026-00001", Value: firstBytes}, nil)
	iterator.NextReturnsOnCall(1, &queryresult.KV{Key: "ART-2026-00002", Value: secondBytes}, nil)
	iterator.NextReturnsOnCall(2, &queryresult.KV{Key: smartcontract.ArtifactCounterKey, Value: []byte("2")}, nil)

	stub.GetStateByRangeReturns(iterator, nil)
	all, err := cc.GetAllArtifacts(ctx)
	require.NoError(t, err)
	require.Len(t, all, 2)
	require.Equal(t, "ART-2026-00001", all[0].ID)
	require.Equal(t, "ART-2026-00002", all[1].ID)
}

func TestGetProvenance(t *testing.T) {
	world := newFakeWorldState()
	ctx, _ := buildContext(t, smartcontract.RegistrarMSPID, "Admin@org1", world)
	cc := smartcontract.SmartContract{}

	_, err := cc.RegisterArtifact(ctx, "ABC", "SHA-256", "Lange", "Migrant", 1936, "tech", "dim", "alice")
	require.NoError(t, err)

	prov, err := cc.GetProvenance(ctx, "ART-2026-00001")
	require.NoError(t, err)
	require.Empty(t, prov)

	_, err = cc.TransferArtifact(ctx, "ART-2026-00001", "bob")
	require.NoError(t, err)

	prov, err = cc.GetProvenance(ctx, "ART-2026-00001")
	require.NoError(t, err)
	require.Len(t, prov, 1)
	require.Equal(t, "alice", prov[0].From)
	require.Equal(t, "bob", prov[0].To)
}

func TestInitLedger(t *testing.T) {
	world := newFakeWorldState()
	ctx, _ := buildContext(t, smartcontract.RegistrarMSPID, "Admin@org1", world)
	cc := smartcontract.SmartContract{}

	require.NoError(t, cc.InitLedger(ctx))

	a, err := cc.ReadArtifact(ctx, "ART-2026-00001")
	require.NoError(t, err)
	require.Equal(t, "Henri Cartier-Bresson", a.Author)

	a, err = cc.ReadArtifact(ctx, "ART-2026-00002")
	require.NoError(t, err)
	require.Equal(t, "Dorothea Lange", a.Author)

	// next registration must continue from 00003
	next, err := cc.RegisterArtifact(ctx, "FFF", "SHA-256", "X", "Y", 1900, "t", "d", "o")
	require.NoError(t, err)
	require.Equal(t, "ART-2026-00003", next.ID)
}

func TestRegisterArtifact_PropagatesPutStateError(t *testing.T) {
	world := newFakeWorldState()
	ctx, stub := buildContext(t, smartcontract.RegistrarMSPID, "Admin@org1", world)
	cc := smartcontract.SmartContract{}

	stub.PutStateCalls(nil)
	stub.PutStateReturns(fmt.Errorf("disk full"))

	_, err := cc.RegisterArtifact(ctx, "ABC", "SHA-256", "Lange", "Migrant", 1936, "tech", "dim", "alice")
	require.Error(t, err)
}
