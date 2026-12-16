package main

type accounting struct {
	Project        string `json:"project"`
	ProjectName    string `json:"projectName"`
	Cig            string `json:"cig"`
	Cup            string `json:"cup"`
	Program        string `json:"program"`
	ProgramName    string `json:"programName"`
	CostCenter     string `json:"costCenter"`
	CostCenterName string `json:"costCenterName"`
}
type change struct {
	Inherited bool   `json:"inherited,omitempty"`
	CreatedAt string `json:"createdAt"`
	CreatedBy string `json:"createdBy"`
	UpdatedAt string `json:"updatedAt"`
	UpdatedBy string `json:"updatedBy"`
}
type material struct {
	ID string `json:"id"`
	accounting
	change
	Code            string `json:"code"`
	Description     string `json:"description"`
	PartNumber      string `json:"partNumber"`
	SerialNumber    string `json:"serialNumber"`
	Lot             string `json:"lot"`
	MaterialType    string `json:"materialType"`
	OriginCode      string `json:"originCode"`
	Origin          string `json:"origin"`
	Partial         bool   `json:"partial,omitempty"`
	Unit            string `json:"unit"`
	Quantity        string `json:"quantity"`
	UnitWeight      string `json:"unitWeight"`
	UnitValue       string `json:"unitValue"`
	Controlled      bool   `json:"controlled"`
	Article28       bool   `json:"article28"`
	DualUse         bool   `json:"dualUse"`
	Law185          bool   `json:"law185"`
	ExportCode      string `json:"exportCode"`
	Classified      bool   `json:"classified"`
	Classification  string `json:"classification"`
	Cold            bool   `json:"cold"`
	Temperature     string `json:"temperature"`
	Lift            bool   `json:"lift"`
	LiftNotes       string `json:"liftNotes"`
	Dangerous       string `json:"dangerous"`
	DangerousWeight string `json:"dangerousWeight"`
	Xray            string `json:"xray"`
	XrayNotes       string `json:"xrayNotes"`
	Asset           bool   `json:"asset"`
	Capex           string `json:"capex"`
}
type parcel struct {
	ID       string `json:"id"`
	ParentID string `json:"parentId,omitempty"`
	change
	Mem            string            `json:"mem"`
	BoxType        string            `json:"boxType"`
	BoxDescription string            `json:"boxDescription"`
	BoxId          string            `json:"boxId"`
	Length         string            `json:"length"`
	Width          string            `json:"width"`
	Height         string            `json:"height"`
	Tare           string            `json:"tare"`
	Net            string            `json:"net"`
	Gross          string            `json:"gross"`
	Stackable      bool              `json:"stackable"`
	StackNotes     string            `json:"stackNotes"`
	Shock          bool              `json:"shock"`
	ShockNotes     string            `json:"shockNotes"`
	Contents       map[string]string `json:"contents"`
}
type approver struct {
	Sites    []string `json:"sites,omitempty"`
	Sequence string   `json:"sequence"`
	Division string   `json:"division"`
	Role     string   `json:"role"`
	Username string   `json:"username"`
}
type draftBody struct {
	License     string `json:"license"`
	PecpCecc    string `json:"pecpCecc"`
	ExportNote  string `json:"exportNote"`
	ExportText  string `json:"exportText"`
	OpeningDate string `json:"openingDate"`
	accounting
	Completion          string     `json:"completion"`
	Division            string     `json:"division"`
	Kind                string     `json:"kind"`
	Reason              string     `json:"reason"`
	Location            string     `json:"location"`
	PackingDate         string     `json:"packingDate"`
	Notes               string     `json:"notes"`
	RecipientCode       string     `json:"recipientCode,omitempty"`
	RecipientAddressID  string     `json:"recipientAddressId,omitempty"`
	Recipient           string     `json:"recipient"`
	Address             string     `json:"address"`
	CountryCode         string     `json:"countryCode"`
	Country             string     `json:"country"`
	Contact             string     `json:"contact"`
	Email               string     `json:"email"`
	Phone               string     `json:"phone"`
	Delivery            string     `json:"delivery"`
	Hours               string     `json:"hours"`
	PurchaseOrder       string     `json:"purchaseOrder"`
	SalesContract       string     `json:"salesContract"`
	Rda                 string     `json:"rda"`
	Incoterms           string     `json:"incoterms"`
	IncotermsName       string     `json:"incotermsName"`
	IncotermsPlace      string     `json:"incotermsPlace"`
	Porto               string     `json:"porto"`
	Currency            string     `json:"currency"`
	CurrencyName        string     `json:"currencyName"`
	Inspection          bool       `json:"inspection"`
	InspectionNotes     string     `json:"inspectionNotes"`
	Other               bool       `json:"other"`
	OtherNotes          string     `json:"otherNotes"`
	AdditionalNotes     string     `json:"additionalNotes"`
	Owner               string     `json:"owner"`
	OwnerAttention      string     `json:"ownerAttention"`
	Transferee          string     `json:"transferee"`
	TransfereeAttention string     `json:"transfereeAttention"`
	Broker              string     `json:"broker"`
	BrokerAttention     string     `json:"brokerAttention"`
	BrokerEmail         string     `json:"brokerEmail"`
	BrokerPhone         string     `json:"brokerPhone"`
	Lines               []material `json:"lines"`
	Boxes               []parcel   `json:"boxes"`
	Approvers           []approver `json:"approvers"`
}
