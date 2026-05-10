package main

import (
	"log"
	"os"

	"github.com/hyperledger/fabric-chaincode-go/v2/shim"
	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
	"github.com/timur/vintana/chaincode/smartcontract"
)

func main() {
	cc, err := contractapi.NewChaincode(&smartcontract.SmartContract{})
	if err != nil {
		log.Panicf("error creating vintana chaincode: %v", err)
	}

	// CCaaS mode: when CHAINCODE_SERVER_ADDRESS is set the chaincode runs as
	// a standalone gRPC server. The peer connects to it using the address from
	// connection.json — no docker-in-docker needed (gone the Windows pain).
	if addr := os.Getenv("CHAINCODE_SERVER_ADDRESS"); addr != "" {
		server := &shim.ChaincodeServer{
			CCID:    os.Getenv("CHAINCODE_ID"),
			Address: addr,
			CC:      cc,
			TLSProps: shim.TLSProperties{
				Disabled: true,
			},
		}
		log.Printf("vintana chaincode listening on %s (CCaaS), CCID=%s", addr, os.Getenv("CHAINCODE_ID"))
		if err := server.Start(); err != nil {
			log.Panicf("error starting vintana chaincode server: %v", err)
		}
		return
	}

	// Traditional mode (peer-built). Kept for completeness.
	if err := cc.Start(); err != nil {
		log.Panicf("error starting vintana chaincode: %v", err)
	}
}
