package mocks

import (
	"crypto/x509"
	"fmt"
)

// ClientIdentity is a hand-written test double for cid.ClientIdentity.
// We don't run counterfeiter on it because the surface we exercise is small.
type ClientIdentity struct {
	IDValue    string
	IDError    error
	MSPIDValue string
	MSPIDError error
	Attributes map[string]string
	Cert       *x509.Certificate
	CertError  error
}

func (c *ClientIdentity) GetID() (string, error) {
	return c.IDValue, c.IDError
}

func (c *ClientIdentity) GetMSPID() (string, error) {
	return c.MSPIDValue, c.MSPIDError
}

func (c *ClientIdentity) GetAttributeValue(name string) (string, bool, error) {
	if c.Attributes == nil {
		return "", false, nil
	}
	v, ok := c.Attributes[name]
	return v, ok, nil
}

func (c *ClientIdentity) AssertAttributeValue(name, value string) error {
	v, ok, err := c.GetAttributeValue(name)
	if err != nil {
		return err
	}
	if !ok {
		return fmt.Errorf("attribute %q not found", name)
	}
	if v != value {
		return fmt.Errorf("attribute %q mismatch: %q != %q", name, v, value)
	}
	return nil
}

func (c *ClientIdentity) GetX509Certificate() (*x509.Certificate, error) {
	return c.Cert, c.CertError
}
