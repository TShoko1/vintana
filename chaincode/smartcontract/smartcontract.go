package smartcontract

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
)

const (
	StatusRegistered   = "REGISTERED"
	RegistrarMSPID     = "Org1MSP"
	ArtifactCounterKey = "ART_COUNTER"
)

// SmartContract реализует логику гибридной сертификации (см. гл. 2 ВКР).
type SmartContract struct {
	contractapi.Contract
}

// Artifact — ончейн-запись об артефакте (см. таблицу 11 ВКР).
type Artifact struct {
	ID               string            `json:"id"`
	ImageHash        string            `json:"imageHash"`
	HashAlgorithm    string            `json:"hashAlgorithm"`
	Author           string            `json:"author"`
	Title            string            `json:"title"`
	Year             int               `json:"year"`
	Technique        string            `json:"technique"`
	Dimensions       string            `json:"dimensions"`
	CurrentOwner     string            `json:"currentOwner"`
	RegistrarID      string            `json:"registrarId"`
	RegistrationDate string            `json:"registrationDate"`
	Status           string            `json:"status"`
	Provenance       []ProvenanceEntry `json:"provenance"`
}

// ProvenanceEntry — запись истории владения, добавляется при каждой передаче.
type ProvenanceEntry struct {
	From   string `json:"from"`
	To     string `json:"to"`
	Date   string `json:"date"`
	TxHash string `json:"txHash"`
}

// VerificationResult — результат сравнения хеша при проверке подлинности.
type VerificationResult struct {
	Match      bool      `json:"match"`
	Verdict    string    `json:"verdict"`
	ID         string    `json:"id"`
	Algorithm  string    `json:"hashAlgorithm"`
	StoredHash string    `json:"storedHash"`
	GivenHash  string    `json:"givenHash"`
	Artifact   *Artifact `json:"artifact,omitempty"`
}

// requireRegistrar verifies the caller belongs to the Registrar MSP.
// Org1MSP в test-network назначен ролью Регистратора (галерея/аукционный дом).
func (s *SmartContract) requireRegistrar(ctx contractapi.TransactionContextInterface) (string, error) {
	mspID, err := ctx.GetClientIdentity().GetMSPID()
	if err != nil {
		return "", fmt.Errorf("не удалось получить MSP вызывающей стороны: %v", err)
	}
	if mspID != RegistrarMSPID {
		return mspID, fmt.Errorf("операция запрещена политикой MSP: требуется %q, получен %q", RegistrarMSPID, mspID)
	}
	return mspID, nil
}

func (s *SmartContract) callerID(ctx contractapi.TransactionContextInterface) (string, error) {
	id, err := ctx.GetClientIdentity().GetID()
	if err != nil {
		return "", fmt.Errorf("не удалось получить идентификатор вызывающей стороны: %v", err)
	}
	return id, nil
}

func nowFromTx(ctx contractapi.TransactionContextInterface) (string, time.Time, error) {
	ts, err := ctx.GetStub().GetTxTimestamp()
	if err != nil {
		return "", time.Time{}, fmt.Errorf("не удалось получить временную метку транзакции: %v", err)
	}
	t := ts.AsTime().UTC()
	return t.Format(time.RFC3339), t, nil
}

func (s *SmartContract) nextArtifactID(ctx contractapi.TransactionContextInterface, year int) (string, error) {
	stub := ctx.GetStub()
	raw, err := stub.GetState(ArtifactCounterKey)
	if err != nil {
		return "", fmt.Errorf("не удалось прочитать счётчик артефактов: %v", err)
	}
	counter := 0
	if raw != nil {
		if err := json.Unmarshal(raw, &counter); err != nil {
			return "", fmt.Errorf("повреждённое значение счётчика: %v", err)
		}
	}
	counter++
	updated, err := json.Marshal(counter)
	if err != nil {
		return "", fmt.Errorf("ошибка сериализации счётчика: %v", err)
	}
	if err := stub.PutState(ArtifactCounterKey, updated); err != nil {
		return "", fmt.Errorf("не удалось сохранить счётчик: %v", err)
	}
	return fmt.Sprintf("ART-%04d-%05d", year, counter), nil
}

// InitLedger seeds two demo artifacts so a fresh deployment has data for screenshots.
func (s *SmartContract) InitLedger(ctx contractapi.TransactionContextInterface) error {
	demoTime, _ := time.Parse(time.RFC3339, "2026-01-15T10:00:00Z")
	demos := []Artifact{
		{
			ID:               "ART-2026-00001",
			ImageHash:        "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
			HashAlgorithm:    "SHA-256",
			Author:           "Henri Cartier-Bresson",
			Title:            "Behind the Gare Saint-Lazare",
			Year:             1932,
			Technique:        "Желатиносеребряный отпечаток",
			Dimensions:       "30x40 см",
			CurrentOwner:     "MoMA",
			RegistrarID:      "DEMO_REGISTRAR",
			RegistrationDate: demoTime.Format(time.RFC3339),
			Status:           StatusRegistered,
			Provenance:       []ProvenanceEntry{},
		},
		{
			ID:               "ART-2026-00002",
			ImageHash:        "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
			HashAlgorithm:    "SHA-256",
			Author:           "Ansel Adams",
			Title:            "Moonrise, Hernandez, New Mexico",
			Year:             1941,
			Technique:        "Желатиносеребряный отпечаток",
			Dimensions:       "40x50 см",
			CurrentOwner:     "The Ansel Adams Gallery",
			RegistrarID:      "DEMO_REGISTRAR",
			RegistrationDate: demoTime.Format(time.RFC3339),
			Status:           StatusRegistered,
			Provenance:       []ProvenanceEntry{},
		},
	}
	for _, a := range demos {
		b, err := json.Marshal(a)
		if err != nil {
			return fmt.Errorf("ошибка сериализации демо-записи: %v", err)
		}
		if err := ctx.GetStub().PutState(a.ID, b); err != nil {
			return fmt.Errorf("failed to put to world state. %v", err)
		}
	}
	cnt, _ := json.Marshal(2)
	return ctx.GetStub().PutState(ArtifactCounterKey, cnt)
}

// RegisterArtifact creates a new on-chain record. Required role: Registrar (Org1MSP).
func (s *SmartContract) RegisterArtifact(
	ctx contractapi.TransactionContextInterface,
	imageHash, hashAlgorithm, author, title string,
	year int,
	technique, dimensions, ownerID string,
) (*Artifact, error) {
	registrarMSP, err := s.requireRegistrar(ctx)
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(imageHash) == "" {
		return nil, fmt.Errorf("imageHash обязателен")
	}
	if strings.TrimSpace(hashAlgorithm) == "" {
		return nil, fmt.Errorf("hashAlgorithm обязателен")
	}
	if strings.TrimSpace(author) == "" || strings.TrimSpace(title) == "" {
		return nil, fmt.Errorf("author и title обязательны")
	}
	if strings.TrimSpace(ownerID) == "" {
		return nil, fmt.Errorf("ownerID обязателен")
	}
	if year < 1800 || year > 2100 {
		return nil, fmt.Errorf("year вне допустимого диапазона 1800..2100")
	}

	registrationISO, txTime, err := nowFromTx(ctx)
	if err != nil {
		return nil, err
	}
	id, err := s.nextArtifactID(ctx, txTime.Year())
	if err != nil {
		return nil, err
	}
	exists, err := s.ArtifactExists(ctx, id)
	if err != nil {
		return nil, err
	}
	if exists {
		return nil, fmt.Errorf("сгенерированный идентификатор %s уже существует", id)
	}

	artifact := Artifact{
		ID:               id,
		ImageHash:        strings.ToLower(strings.TrimSpace(imageHash)),
		HashAlgorithm:    strings.TrimSpace(hashAlgorithm),
		Author:           strings.TrimSpace(author),
		Title:            strings.TrimSpace(title),
		Year:             year,
		Technique:        strings.TrimSpace(technique),
		Dimensions:       strings.TrimSpace(dimensions),
		CurrentOwner:     strings.TrimSpace(ownerID),
		RegistrarID:      registrarMSP,
		RegistrationDate: registrationISO,
		Status:           StatusRegistered,
		Provenance:       []ProvenanceEntry{},
	}
	b, err := json.Marshal(artifact)
	if err != nil {
		return nil, fmt.Errorf("ошибка сериализации артефакта: %v", err)
	}
	if err := ctx.GetStub().PutState(id, b); err != nil {
		return nil, fmt.Errorf("не удалось записать артефакт: %v", err)
	}
	return &artifact, nil
}

// TransferArtifact records ownership change. Allowed when caller is the
// current owner identity, OR when caller is from the Registrar MSP acting
// as a notary for offline-signed transfers (см. модель доступа гл. 2.4).
func (s *SmartContract) TransferArtifact(
	ctx contractapi.TransactionContextInterface,
	id, newOwnerID string,
) (*Artifact, error) {
	if strings.TrimSpace(newOwnerID) == "" {
		return nil, fmt.Errorf("newOwnerID обязателен")
	}
	artifact, err := s.ReadArtifact(ctx, id)
	if err != nil {
		return nil, err
	}
	caller, err := s.callerID(ctx)
	if err != nil {
		return nil, err
	}
	mspID, _ := ctx.GetClientIdentity().GetMSPID()

	authorized := strings.EqualFold(caller, artifact.CurrentOwner) || mspID == RegistrarMSPID
	if !authorized {
		return nil, fmt.Errorf(
			"передача запрещена: вызывающая сторона не является текущим владельцем (currentOwner=%q, MSP=%q)",
			artifact.CurrentOwner, mspID,
		)
	}

	dateISO, _, err := nowFromTx(ctx)
	if err != nil {
		return nil, err
	}
	previousOwner := artifact.CurrentOwner
	artifact.CurrentOwner = strings.TrimSpace(newOwnerID)
	artifact.Provenance = append(artifact.Provenance, ProvenanceEntry{
		From:   previousOwner,
		To:     artifact.CurrentOwner,
		Date:   dateISO,
		TxHash: ctx.GetStub().GetTxID(),
	})
	b, err := json.Marshal(artifact)
	if err != nil {
		return nil, fmt.Errorf("ошибка сериализации артефакта: %v", err)
	}
	if err := ctx.GetStub().PutState(id, b); err != nil {
		return nil, fmt.Errorf("не удалось обновить артефакт: %v", err)
	}
	return artifact, nil
}

// VerifyArtifact compares the supplied hash against the one stored on-chain.
func (s *SmartContract) VerifyArtifact(
	ctx contractapi.TransactionContextInterface,
	id, providedHash string,
) (*VerificationResult, error) {
	artifact, err := s.ReadArtifact(ctx, id)
	if err != nil {
		return nil, err
	}
	stored := strings.ToLower(strings.TrimSpace(artifact.ImageHash))
	given := strings.ToLower(strings.TrimSpace(providedHash))
	match := stored != "" && stored == given
	verdict := "ПОДДЕЛКА"
	if match {
		verdict = "ПОДЛИННО"
	}
	return &VerificationResult{
		Match:      match,
		Verdict:    verdict,
		ID:         artifact.ID,
		Algorithm:  artifact.HashAlgorithm,
		StoredHash: stored,
		GivenHash:  given,
		Artifact:   artifact,
	}, nil
}

// ReadArtifact returns the artifact stored under the given key.
func (s *SmartContract) ReadArtifact(ctx contractapi.TransactionContextInterface, id string) (*Artifact, error) {
	b, err := ctx.GetStub().GetState(id)
	if err != nil {
		return nil, fmt.Errorf("не удалось прочитать состояние: %v", err)
	}
	if b == nil {
		return nil, fmt.Errorf("артефакт %s не найден", id)
	}
	var a Artifact
	if err := json.Unmarshal(b, &a); err != nil {
		return nil, fmt.Errorf("ошибка десериализации артефакта: %v", err)
	}
	return &a, nil
}

// ArtifactExists reports whether the given ID is recorded in the world state.
func (s *SmartContract) ArtifactExists(ctx contractapi.TransactionContextInterface, id string) (bool, error) {
	b, err := ctx.GetStub().GetState(id)
	if err != nil {
		return false, fmt.Errorf("не удалось прочитать состояние: %v", err)
	}
	return b != nil, nil
}

// GetAllArtifacts returns every artifact in the ledger (the counter key is filtered out).
func (s *SmartContract) GetAllArtifacts(ctx contractapi.TransactionContextInterface) ([]*Artifact, error) {
	iter, err := ctx.GetStub().GetStateByRange("", "")
	if err != nil {
		return nil, err
	}
	defer iter.Close()
	out := []*Artifact{}
	for iter.HasNext() {
		kv, err := iter.Next()
		if err != nil {
			return nil, err
		}
		if kv.Key == ArtifactCounterKey {
			continue
		}
		var a Artifact
		if err := json.Unmarshal(kv.Value, &a); err != nil {
			continue
		}
		if a.ID == "" {
			continue
		}
		out = append(out, &a)
	}
	return out, nil
}

// GetProvenance returns ownership history of the artifact.
func (s *SmartContract) GetProvenance(ctx contractapi.TransactionContextInterface, id string) ([]ProvenanceEntry, error) {
	a, err := s.ReadArtifact(ctx, id)
	if err != nil {
		return nil, err
	}
	if a.Provenance == nil {
		return []ProvenanceEntry{}, nil
	}
	return a.Provenance, nil
}
